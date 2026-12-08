import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runCollection } from "../bounties/collect.js";
import { runImport } from "../bounties/import.js";
import { listPrograms, publicFeed } from "../bounties/queries.js";
import { addCorrection, recomputeProgram } from "../bounties/store.js";
import { fakeHttp, fixture, standardRoutes } from "../bounties/testing/fixtures.js";
import { assertIntegrationConfigured, createTestDatabase, REPO_ROOT, runMigrate, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Migration 0017 (verification level project_announced), rehearsed on a disposable database with the REAL runner and the REAL rollback:
 *  - starting from the schema the next release upgrades (production's 0001-0007, 0011-0014, plus 0015-0016), with bounty data written
 *    by the PREVIOUS code (the bounties code of commit OLD, extracted with `git archive` and run as is);
 *  - apply: every existing row byte-identical; nothing is upgraded on the code change alone (no silent upgrade);
 *  - a level changes only on a new observation or a recorded operator action, with history;
 *  - the previous code still works against the migrated schema (the API rolled back while the migration stays);
 *  - rollback with project_announced rows present REFUSES (nothing changes); with the operator's explicit opt-in it maps them back to
 *    social_reported, recorded in history, and restores exactly the previous catalog; then re-apply gives exactly the migrated catalog.
 */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const OLD = "df18e2c"; // dev/research-readiness before 0017: the code a rolled-back API would run
const BEFORE = ["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0011", "0012", "0013", "0014", "0015", "0016"];
const all = readdirSync(join(REPO_ROOT, "db", "migrations")).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const T0 = new Date("2026-11-27T06:00:00.000Z");
const at = (h: number) => () => new Date(T0.getTime() + h * 3600_000);

async function catalog(pool: pg.Pool): Promise<string> {
  const q = async (text: string) => JSON.stringify((await pool.query(text)).rows);
  return [
    await q(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`),
    await q(`SELECT conrelid::regclass::text AS t, conname, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`),
    await q(`SELECT indexrelid::regclass::text AS i, pg_get_indexdef(indexrelid) AS d FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid WHERE c.relnamespace = 'public'::regnamespace ORDER BY 1`),
  ].join("\n");
}
/** md5 of every row of every given table, over the columns the tables had BEFORE 0017 (so an added column does not count as a change) */
let COLS: Record<string, string> = {};
async function data(pool: pg.Pool, tables: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of tables) {
    const row = COLS[t] ? `row(${COLS[t]})` : "x";
    out[t] = (await pool.query<{ h: string; n: string }>(`SELECT md5(coalesce(string_agg(${row}::text, '|' ORDER BY ${row}::text), '')) AS h, count(*) AS n FROM ${t} x`)).rows.map((r) => `${r.n}:${r.h}`)[0]!;
  }
  return out;
}
const pick = (d: Record<string, string>, ts: readonly string[]) => Object.fromEntries(ts.map((t) => [t, d[t]]));

type OldBounties = { runImport: typeof runImport; runCollection: typeof runCollection; recomputeProgram: typeof recomputeProgram; listPrograms: typeof listPrograms; publicFeed: typeof publicFeed };

describe.skipIf(skipIntegration)("migration 0017 (project_announced): rehearsal, no silent upgrade, old code on the new schema, rollback, re-apply", () => {
  let db: TestDatabase; let dir: string; let oldDir: string; let old: OldBounties;
  const stage = (numbers: readonly string[]) => {
    rmSync(join(dir, "db"), { recursive: true, force: true }); mkdirSync(join(dir, "db", "migrations"), { recursive: true });
    for (const f of all.filter((x) => numbers.includes(x.slice(0, 4)))) copyFileSync(join(REPO_ROOT, "db", "migrations", f), join(dir, "db", "migrations", f));
  };
  const migrate = async (numbers: readonly string[]) => { stage(numbers); const r = await runMigrate({ directUrl: db.url, cwd: dir }); expect(r.code, r.stderr).toBe(0); return r.stdout; };
  const ROLLBACK = readFileSync(join(REPO_ROOT, "db", "rollbacks", "0017_bounty_project_announced.rollback.sql"), "utf8");
  const owner = () => db.ownerPool;
  const prog = async (id: string) => (await owner().query("SELECT verification, verification_strength, verification_evidence, status FROM bounty_programs WHERE id = $1", [id])).rows[0];
  const changes = async (id: string) => (await owner().query("SELECT field, old_value, new_value, source_key FROM bounty_program_changes WHERE program_id = $1 AND field LIKE 'verification%' ORDER BY id", [id])).rows;
  const recompute = async (fn: typeof recomputeProgram, id: string, h: number) => {
    const c = await owner().connect();
    try { await c.query("BEGIN"); const r = await fn(c, id, at(h)()); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  };
  const oembed = (url: string) => `https://publish.x.com/oembed?url=${encodeURIComponent(url)}&omit_script=1&dnt=true`;
  const yenoUrl = "https://x.com/yenomarkets/status/2126677303245918631";
  const routes = () => fakeHttp({ ...standardRoutes(), [oembed(yenoUrl)]: { body: fixture("x-oembed-yeno.json"), contentType: "application/json" } });
  // SYNTHETIC post (written for this test), pasted with its URL: the author handle comes from the URL, the contact domain matches it
  const acme = { url: "https://x.com/AcmeLabs/status/1866000000000000031", text: "Our bug bounty is live: up to $20,000 for critical bugs. Reports to security@acmelabs.io", submittedBy: "operator" };
  const note = "the project's site footer and docs link @AcmeLabs; checked by hand";

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await createTestDatabase(); dir = mkdtempSync(join(tmpdir(), "mig17-"));
    oldDir = mkdtempSync(join(tmpdir(), "old-api-"));
    execFileSync("bash", ["-c", 'git -C "$1" archive "$2" apps/api/src | tar -x -C "$3"', "_", REPO_ROOT, OLD, oldDir]);
    symlinkSync(join(REPO_ROOT, "node_modules"), join(oldDir, "node_modules"));
    const b = join(oldDir, "apps", "api", "src", "bounties");
    old = { ...(await import(join(b, "import.ts"))), ...(await import(join(b, "collect.ts"))), ...(await import(join(b, "store.ts"))), ...(await import(join(b, "queries.ts"))) } as OldBounties;
  });
  afterAll(async () => { rmSync(dir, { recursive: true, force: true }); rmSync(oldDir, { recursive: true, force: true }); await db?.drop(); });

  it("the previous code is really the previous code (no project_announced, scoring bounty-rank/1)", () => {
    expect(readFileSync(join(oldDir, "apps/api/src/bounties/rank.ts"), "utf8")).toMatch(/SCORING_VERSION = "bounty-rank\/1"/);
    expect(readFileSync(join(oldDir, "apps/api/src/bounties/resolve.ts"), "utf8")).not.toMatch(/project_announced"/);
  });

  it("apply, no silent upgrade, recorded changes, old code on the new schema, rollback (refused, then mapped), re-apply", async () => {
    // 1. the schema the next release upgrades, with records written by the previous code (the YeNo post as the owner imported it)
    await migrate(BEFORE);
    await owner().query("UPDATE bounty_sources SET enabled = true WHERE source_key IN ('sherlock', 'hackenproof')");
    expect((await old.runCollection(owner(), { trigger: "test", startedBy: "test", http: routes(), now: at(0), sleep: async () => undefined })).status).toBe("succeeded");
    const y = await old.runImport(owner(), routes(), { url: yenoUrl, submittedBy: "operator" }, at(1), "user_initiated");
    const a = await old.runImport(owner(), routes(), acme, at(1.1), "user_initiated");
    expect(y.items[0]).toMatchObject({ project: "YeNo", verification: "social_reported" });
    expect(a.items[0]).toMatchObject({ project: "AcmeLabs", verification: "social_reported" });
    expect(a.items[0]!.basis).toMatch(/^posted by @AcmeLabs, the project's own account \(likely\)/);
    const yeno = y.items[0]!.programId; const acmeId = a.items[0]!.programId;
    const tables = (await owner().query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).rows.map((r) => r.t);
    const kept = tables.filter((t) => t !== "schema_migrations");
    COLS = Object.fromEntries((await owner().query<{ t: string; c: string }>("SELECT table_name AS t, string_agg('x.' || quote_ident(column_name), ', ' ORDER BY ordinal_position) AS c FROM information_schema.columns WHERE table_schema = 'public' GROUP BY 1")).rows.map((r) => [r.t, r.c]));
    const cat0 = await catalog(owner()); const data0 = await data(owner(), kept);

    // 2. apply 0017 with the real runner: only 0017 runs, and every existing row is byte-identical
    expect((await migrate([...BEFORE, "0017"])).match(/Applied (\d{4})/g)).toEqual(["Applied 0017"]);
    const cat1 = await catalog(owner());
    expect(cat1).not.toBe(cat0);
    expect(await data(owner(), kept)).toEqual(data0);
    expect((await owner().query("SELECT count(*)::int AS n FROM bounty_programs WHERE verification_strength IS NOT NULL OR verification_evidence IS NOT NULL")).rows[0].n).toBe(0);

    // 3. NO SILENT UPGRADE: the new code re-resolving existing records (directly, and through a full collection) changes no level
    const y0 = await changes(yeno);
    expect((await recompute(recomputeProgram, yeno, 2)).verification).toBe("social_reported");
    expect((await runCollection(owner(), { trigger: "test", startedBy: "test", http: routes(), now: at(2.1), sleep: async () => undefined, force: true })).status).toBe("succeeded");
    expect(await prog(yeno)).toMatchObject({ verification: "social_reported", verification_strength: null, verification_evidence: null });
    expect(await prog(acmeId)).toMatchObject({ verification: "social_reported", verification_strength: null });
    expect(await changes(yeno)).toEqual(y0);
    expect((await owner().query("SELECT count(*)::int AS n FROM bounty_programs WHERE verification = 'project_announced'")).rows[0].n).toBe(0);
    const score = async (id: string) => (await owner().query("SELECT s.components->'credibility'->'score' AS c FROM bounty_scores s WHERE s.program_id = $1 AND s.scoring_version = 'bounty-rank/2'", [id])).rows[0]?.c;
    expect(await score(yeno)).toBe(20); // re-scored under bounty-rank/2, still 20: the level did not change

    // 4. a change of level needs a NEW observation or a recorded operator action, and is recorded in history
    //    (a) YeNo: the post observed again (a re-import), assessed under the current rules -> likely, 40
    const y2 = await runImport(owner(), routes(), { url: yenoUrl, submittedBy: "operator" }, at(3), "user_initiated");
    expect(y2.items[0]).toMatchObject({ programId: yeno, outcome: "updated", verification: "project_announced" });
    expect(await prog(yeno)).toMatchObject({ verification: "project_announced", verification_strength: "likely", verification_evidence: { strength: "likely", trigger: "observation", handle: "yenomarkets", linked_by: null } });
    expect(await score(yeno)).toBe(40);
    expect((await changes(yeno)).slice(y0.length)).toEqual([
      { field: "verification", old_value: "social_reported", new_value: "project_announced", source_key: "x" },
      { field: "verificationStrength", old_value: null, new_value: "likely", source_key: "x" },
      expect.objectContaining({ field: "verificationEvidence", old_value: null, source_key: "x" }),
    ]);
    //    (b) Acme: an explicit re-resolution by the operator (likely, from the post alone), then an operator mapping (confirmed, 60)
    await expect(addCorrection(owner(), acmeId, { field: "announcementReview", value: true, note: "", by: "operator" })).rejects.toMatchObject({ code: "note_required" });
    await expect(addCorrection(owner(), acmeId, { field: "socialAccount", value: "acmelabs.io", note, by: "operator" })).rejects.toMatchObject({ code: "invalid_value" });
    expect((await addCorrection(owner(), acmeId, { field: "announcementReview", value: true, note: "re-resolve under the project_announced rules", by: "operator" }, at(3.1)())).announcement).toMatchObject({ strength: "likely", trigger: "operator_review" });
    expect(await score(acmeId)).toBe(40);
    const r = await addCorrection(owner(), acmeId, { field: "socialAccount", value: "https://x.com/AcmeLabs", note, by: "operator" }, at(3.2)());
    expect(r.announcement).toMatchObject({ strength: "confirmed", linkedBy: { kind: "operator_mapping", note, by: "operator" } });
    expect(await prog(acmeId)).toMatchObject({ verification: "project_announced", verification_strength: "confirmed" });
    expect(await score(acmeId)).toBe(60);
    expect((await changes(acmeId)).map((c) => [c.field, c.old_value, c.new_value, c.source_key])).toEqual([
      ["verification", "social_reported", "project_announced", "operator"], ["verificationStrength", null, "likely", "operator"], ["verificationEvidence", null, expect.anything(), "operator"],
      ["verificationStrength", "likely", "confirmed", "operator"], ["verificationEvidence", expect.anything(), expect.anything(), "operator"],
    ]);
    // the API filter and the public feed carry the level and its strength
    expect((await listPrograms(owner(), { verificationStrength: "confirmed" })).items.map((x) => x.id)).toEqual([acmeId]);
    const feed = (await publicFeed(owner())).programmes as Array<Record<string, unknown>>;
    expect(feed.find((p) => p.id === yeno)).toMatchObject({ verification: "project_announced", verification_strength: "likely", scoring_version: "bounty-rank/3" }); // the current version (0055 added /3; /2 is still stored, line 121)
    expect(feed.find((p) => p.id === acmeId)!.verification_basis).toMatch(/confirmed as the project's own account: operator mapping by operator/);

    // 5. COMPATIBILITY: the previous code against the migrated schema (API rolled back, migration kept) still works
    const oldFeed = (await old.publicFeed(owner())).programmes as Array<Record<string, unknown>>;
    expect(oldFeed.find((p) => p.id === acmeId)).toMatchObject({ verification: "project_announced" });
    expect((await old.listPrograms(owner(), { verification: "social_reported", limit: 5 })).total).toBeGreaterThanOrEqual(0);
    const o2 = await old.runImport(owner(), fakeHttp(standardRoutes()), { url: "https://x.com/bountyfeed/status/1866000000000000032", text: "Big news from @OtherProto: a new bug bounty up to $50,000 for critical bugs. otherproto.xyz/security", submittedBy: "operator" }, at(4), "user_initiated");
    expect(o2).toMatchObject({ status: "succeeded", added: 1 });
    // the old rules re-resolve Acme to social_reported (they know no other level): a plain UPDATE the widened schema accepts, in history
    expect((await recompute(old.recomputeProgram, acmeId, 4.1)).verification).toBe("social_reported");
    expect((await changes(acmeId)).at(-1)).toMatchObject({ field: "verification", old_value: "project_announced", new_value: "social_reported" });
    // and the new code, back again, re-derives exactly the recorded level from the same observations
    expect((await recompute(recomputeProgram, acmeId, 4.2)).announcement).toMatchObject({ strength: "confirmed" });
    expect(await prog(acmeId)).toMatchObject({ verification: "project_announced", verification_strength: "confirmed" });

    // 6. ROLLBACK with data present: refused while rows hold project_announced; nothing changes
    const pre = await data(owner(), tables);
    const c = await owner().connect();
    try {
      await expect(c.query(ROLLBACK)).rejects.toThrow(/rollback of 0017 refused: 2 programme\(s\) hold verification project_announced/);
      await c.query("ROLLBACK");
    } finally { c.release(); }
    expect(await catalog(owner())).toBe(cat1);
    expect(await data(owner(), tables)).toEqual(pre);
    //    with the operator's explicit opt-in: mapped back to social_reported, recorded, the previous catalog restored exactly
    const maxChange = Number((await owner().query("SELECT max(id) AS m FROM bounty_program_changes")).rows[0].m);
    const c2 = await owner().connect();
    try { await c2.query("SET agentsmith.rollback_0017 = 'map_to_social_reported'"); await c2.query(ROLLBACK); } finally { await c2.query("RESET agentsmith.rollback_0017"); c2.release(); }
    expect(await catalog(owner())).toBe(cat0);
    expect((await owner().query("SELECT verification FROM bounty_programs WHERE id = ANY($1) ORDER BY verification", [[yeno, acmeId]])).rows.map((x) => x.verification)).toEqual(["social_reported", "social_reported"]);
    expect((await owner().query("SELECT program_id, field, old_value, new_value, source_key FROM bounty_program_changes WHERE id > $1 ORDER BY program_id", [maxChange])).rows)
      .toEqual([yeno, acmeId].sort().map((id) => ({ program_id: id, field: "verification", old_value: "project_announced", new_value: "social_reported", source_key: "operator" })));
    const untouched = kept.filter((t) => t !== "bounty_programs" && t !== "bounty_program_changes");
    expect(pick(await data(owner(), untouched), untouched)).toEqual(pick(pre, untouched)); // observations, scores, imports: unchanged
    expect((await owner().query("SELECT count(*)::int AS n FROM bounty_program_changes WHERE id <= $1", [maxChange])).rows[0].n)
      .toBe(Number(pre.bounty_program_changes!.split(":")[0])); // every earlier history row kept
    expect((await owner().query("SELECT count(*)::int AS n FROM schema_migrations WHERE name LIKE '0017%'")).rows[0].n).toBe(0);
    // the previous code works on the rolled-back schema, and the restored CHECK refuses the new value again
    expect((await recompute(old.recomputeProgram, yeno, 5)).verification).toBe("social_reported");
    await expect(owner().query("UPDATE bounty_programs SET verification = 'project_announced' WHERE id = $1", [yeno])).rejects.toThrow(/bounty_programs_verification_check/);

    // 7. RE-APPLY: exactly the migrated catalog; the new code re-derives the levels from the kept observations
    expect((await migrate([...BEFORE, "0017"])).match(/Applied (\d{4})/g)).toEqual(["Applied 0017"]);
    expect(await catalog(owner())).toBe(cat1);
    expect((await recompute(recomputeProgram, acmeId, 6)).announcement).toMatchObject({ strength: "confirmed" });
    expect((await recompute(recomputeProgram, yeno, 6)).announcement).toMatchObject({ strength: "likely" });
  });
});
