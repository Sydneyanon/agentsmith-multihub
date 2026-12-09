import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import type { HttpGet } from "../bounties/http.js";
import { HUNT_RESULTS_PER_DAY } from "../bounties/hunt-results.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Hunt results (migration 0057) over real Postgres. SYNTHETIC runs only. Covers: auth (only claude's participant token may POST; grok,
 * gpt, the owner token and no token are refused), validation in the route and in the database, the live-claims safety rule (route and
 * table), the upsert (sealed, then graded: one row, two posts), the fixed fields, no delete, the owner route GET /v1/hunts/results
 * (latest in full, nights newest last, scorecard, rule queue), that participant tokens cannot read it, that nothing is fetched, the
 * daily limit and the rollback.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const ROUTE = "/v1/council/participant/hunt-results";
const RESULTS = "/v1/hunts/results";

describe.skipIf(skipIntegration)("hunt results (0057)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}` }); expect(r.statusCode, r.body).toBe(201); return r.json() as { token: string; token_id: string }; };
  const L = (count: number, matched: number | null = null, payout_usd: number | null = null) => ({ count, matched, payout_usd });
  const sealed = (run_key: string, sealed_at: string, over: Record<string, unknown> = {}) => ({ run_key, target: "SYNTHETIC Panoptic", platform: "Code4rena", mode: "practice", kind: "past", sealed_at, unseen: false,
    claims_total: 13, lists: { CERTAIN: L(1), PROBABLE: L(3), LEADS: L(9) }, tokens: 4_200_000, minutes: 378,
    arms: [{ candidate_id: "judge-reasons", label: "Judge reasons", info_only: true, lists: { CERTAIN: L(2), PROBABLE: L(3), LEADS: L(8) } }],
    claims: [{ id: "c1", title: "SYNTHETIC last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, harm_text: "1,240 USDC on 50,000" }],
    rule_queue: [{ id: "judge-reasons", label: "Judge reasons", status: "testing" }, { id: "no-hints", label: "No hints", status: "needs_owner" }], ...over });
  const count = async (t = "hunt_results") => (await db.pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n as number;
  let claude: { token: string; token_id: string }; let grok: { token: string; token_id: string }; let gpt: { token: string; token_id: string };

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined } });
    await app.ready();
    claude = await issue("claude"); grok = await issue("grok"); gpt = await issue("gpt");
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0057; both tables and every column carry a comment", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0057_hunt_results.sql");
    expect((await db.ownerPool.query("SELECT obj_description('hunt_results'::regclass, 'pg_class') AS c")).rows[0].c).toMatch(/never public/);
    expect((await db.ownerPool.query("SELECT obj_description('hunt_result_posts'::regclass, 'pg_class') AS c")).rows[0].c).toMatch(/never public/);
    const uncommented = await db.ownerPool.query("SELECT a.attrelid::regclass::text AS t, a.attname FROM pg_attribute a WHERE a.attrelid IN ('hunt_results'::regclass, 'hunt_result_posts'::regclass) AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL");
    expect(uncommented.rows).toEqual([]);
  });

  it("with no run, the results view is installed and empty", async () => {
    const r = await req(TOKEN, "GET", RESULTS);
    expect(r.statusCode).toBe(200); expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.json()).toMatchObject({ installed: true, latest: null, nights: [], rule_queue: [], loss_ledger: { unseen: [], practice: [] }, scorecard: { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 0 } });
  });

  it("auth: no token and the owner token are 401; grok and gpt are 403; claude stores a run (201 { id, run_key, created, posts, updated_at })", async () => {
    const b = sealed("synthetic-night-1", "2026-12-08T03:41:00Z");
    expect((await app.inject({ method: "POST", url: ROUTE, headers: { "content-type": "application/json" }, payload: JSON.stringify(b) })).statusCode).toBe(401);
    expect((await req(TOKEN, "POST", ROUTE, b)).statusCode).toBe(401); // the operator token is refused on participant routes
    for (const t of [grok, gpt]) { const r = await req(t.token, "POST", ROUTE, b); expect([r.statusCode, r.json().error]).toEqual([403, "participant_not_allowed"]); }
    expect(await count()).toBe(0);
    const c = await req(claude.token, "POST", ROUTE, b);
    expect(c.statusCode, c.body).toBe(201);
    expect(Object.keys(c.json()).sort()).toEqual(["created", "id", "posts", "run_key", "updated_at"]);
    expect(c.json()).toMatchObject({ run_key: "synthetic-night-1", created: true, posts: 1 });
    expect((await db.pool.query("SELECT created_by, created_token, updated_token FROM hunt_results")).rows[0]).toEqual({ created_by: "claude", created_token: claude.token_id, updated_token: claude.token_id });
    expect(await count("hunt_result_posts")).toBe(1);
  });

  it("graded later: the same run is updated in place (one row, two posts); the view shows it graded", async () => {
    const g = await req(claude.token, "POST", ROUTE, sealed("synthetic-night-1", "2026-12-08T03:41:00Z", { graded_at: "2026-12-08T03:52:00Z", judged_total: 11, caught_total: 4, harm_stated: 10,
      lists: { CERTAIN: L(1, 1, 4100), PROBABLE: L(3, 1, 2300), LEADS: L(9, 2) }, claims: [{ id: "c1", title: "SYNTHETIC last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, matched: "H-02", payout_usd: 4100 }] }));
    expect(g.statusCode, g.body).toBe(201); expect(g.json()).toMatchObject({ created: false, posts: 2 });
    expect([await count(), await count("hunt_result_posts")]).toEqual([1, 2]);
    const r = (await req(TOKEN, "GET", RESULTS)).json();
    expect(r.latest).toMatchObject({ run_key: "synthetic-night-1", mode: "practice", kind: "past", unseen: false, sealed_at: "2026-12-08T03:41:00.000Z", graded_at: "2026-12-08T03:52:00.000Z",
      judged_total: 11, caught_total: 4, claims_total: 13, harm_stated: 10, tokens: 4_200_000, minutes: 378, posts: 2,
      lists: { CERTAIN: { count: 1, matched: 1, payout_usd: 4100 }, PROBABLE: { count: 3, matched: 1, payout_usd: 2300 }, LEADS: { count: 9, matched: 2, payout_usd: null } } });
    expect(r.latest.arms).toEqual([{ candidate_id: "judge-reasons", label: "Judge reasons", info_only: true, tokens: null, lists: { CERTAIN: { count: 2, matched: null, payout_usd: null }, PROBABLE: { count: 3, matched: null, payout_usd: null }, LEADS: { count: 8, matched: null, payout_usd: null } } }]);
    expect(r.latest.claims).toEqual([{ id: "c1", title: "SYNTHETIC last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, harm_text: null, matched: "H-02", payout_usd: 4100, note: null }]);
    expect(r.rule_queue).toEqual([{ id: "judge-reasons", label: "Judge reasons", status: "testing", position: null }, { id: "no-hints", label: "No hints", status: "needs_owner", position: null }]);
    expect(r.scorecard).toEqual({ unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 1 });
  });

  it("the miss breakdown and the coverage line are stored (stages in their documented order), returned in latest, and summed into the loss ledger over graded runs", async () => {
    const miss = (stage: string, bugs: number, payout_usd: number) => ({ stage, label: `SYNTHETIC ${stage.replace(/_/g, " ")}`, bugs, highs: bugs > 1 ? 1 : 0, payout_usd });
    const breakdown = [miss("caught", 4, 6400), miss("stone_unturned", 3, 9000), miss("false_in_list", 2, 0), miss("suspected_dropped", 2, 1500)];
    const g = await req(claude.token, "POST", ROUTE, sealed("synthetic-night-1", "2026-12-08T03:41:00Z", { graded_at: "2026-12-08T03:52:00Z", judged_total: 11, caught_total: 4, harm_stated: 10,
      lists: { CERTAIN: L(1, 1, 4100), PROBABLE: L(3, 1, 2300), LEADS: L(9, 2) }, claims: [{ id: "c1", title: "SYNTHETIC last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, matched: "H-02", payout_usd: 4100 }],
      miss_breakdown: breakdown, coverage: { stones: 120, turned: 97, unturned_value: 3 } }));
    expect(g.statusCode, g.body).toBe(201); expect(g.json()).toMatchObject({ created: false, posts: 3 });
    const r = (await req(TOKEN, "GET", RESULTS)).json();
    expect(r.latest.miss_breakdown.map((m: { stage: string }) => m.stage)).toEqual(["stone_unturned", "suspected_dropped", "caught", "false_in_list"]);
    expect(r.latest.miss_breakdown[0]).toEqual({ stage: "stone_unturned", label: "SYNTHETIC stone unturned", bugs: 3, highs: 1, payout_usd: 9000 });
    expect(r.latest.coverage).toEqual({ stones: 120, turned: 97, unturned_value: 3 });
    expect(r.loss_ledger).toEqual({ unseen: [], practice: r.latest.miss_breakdown });
    for (const bad of [{ miss_breakdown: [miss("caught", 1, 1), miss("caught", 1, 1)] }, { miss_breakdown: [miss("forgot", 1, 1)] }, { coverage: { stones: 1, turned: 2, unturned_value: 0 } }]) {
      const x = await req(claude.token, "POST", ROUTE, sealed("synthetic-night-1", "2026-12-08T03:41:00Z", { graded_at: "2026-12-08T03:52:00Z", ...bad }));
      expect(x.statusCode, JSON.stringify(bad)).toBe(400);
    }
    await expect(db.pool.query(`UPDATE hunt_results SET miss_breakdown = '${JSON.stringify(Array.from({ length: 8 }, () => ({})))}'::jsonb`)).rejects.toThrow(/check/i);
    await expect(db.pool.query(`UPDATE hunt_results SET coverage = '[]'::jsonb`)).rejects.toThrow(/check/i);
  });

  it("what makes a run honest is fixed: mode, unseen and sealed_at cannot change, and a graded run stays graded (409); the database refuses it too", async () => {
    for (const over of [{ unseen: true }, { sealed_at: "2026-12-08T03:30:00Z" }, { mode: "live", kind: "live", claims: [] }, {}]) {
      const r = await req(claude.token, "POST", ROUTE, sealed("synthetic-night-1", "2026-12-08T03:41:00Z", over));
      expect([r.statusCode, r.json().error], JSON.stringify(over)).toEqual([409, "run_fixed"]);
    }
    expect(await count("hunt_result_posts")).toBe(3);
    await expect(db.pool.query("UPDATE hunt_results SET unseen = true")).rejects.toThrow(/fixed/);
    await expect(db.pool.query("UPDATE hunt_results SET graded_at = NULL")).rejects.toThrow(/graded/);
    await expect(db.pool.query("UPDATE hunt_results SET created_token = $1", [grok.token_id])).rejects.toThrow(/first post/);
    await expect(db.pool.query("DELETE FROM hunt_results")).rejects.toThrow(/never deleted|permission denied/);
    await expect(db.ownerPool.query("DELETE FROM hunt_results")).rejects.toThrow(/never deleted/);
    await expect(db.pool.query("UPDATE hunt_result_posts SET graded = false")).rejects.toThrow(/append-only|permission denied/);
    await expect(db.ownerPool.query("DELETE FROM hunt_result_posts")).rejects.toThrow(/append-only/);
  });

  it("SAFETY: a live run with claims is refused (400 live_claims_not_allowed) and stores nothing; without claims it is stored; the table refuses live claims even without the route", async () => {
    const before = [await count(), await count("hunt_result_posts")];
    const bad = await req(claude.token, "POST", ROUTE, sealed("synthetic-live-1", "2026-12-09T03:00:00Z", { mode: "live", kind: "live", unseen: true }));
    expect([bad.statusCode, bad.json().error]).toEqual([400, "live_claims_not_allowed"]);
    expect([await count(), await count("hunt_result_posts")]).toEqual(before);
    const ok = await req(claude.token, "POST", ROUTE, sealed("synthetic-live-1", "2026-12-09T03:00:00Z", { mode: "live", kind: "live", unseen: true, claims: [], grade_due: "2027-02-14", rule_queue: [{ id: "live-only", label: "Live only", status: "waiting", position: 1 }] }));
    expect(ok.statusCode, ok.body).toBe(201);
    const later = await req(claude.token, "POST", ROUTE, sealed("synthetic-live-1", "2026-12-09T03:00:00Z", { mode: "live", kind: "live", unseen: true, claims: undefined, rule_queue: undefined, grade_due: "2027-02-14" }));
    expect(later.statusCode, later.body).toBe(201);
    await expect(db.pool.query(`UPDATE hunt_results SET claims = '[{"id":"x"}]'::jsonb WHERE run_key = 'synthetic-live-1'`)).rejects.toThrow(/hunt_results_live_has_no_claims/);
    const r = (await req(TOKEN, "GET", RESULTS)).json();
    expect(r.latest).toMatchObject({ run_key: "synthetic-live-1", mode: "live", claims: [], graded_at: null, grade_due: "2027-02-14T00:00:00.000Z" });
    expect(r.scorecard).toEqual({ unseen_graded: 0, sealed_waiting: 1, next_grade_due: "2027-02-14T00:00:00.000Z", practice_runs: 1 });
  });

  it("a bad body is 400 and stores nothing; the database refuses bad values even without the route", async () => {
    const before = await count("hunt_result_posts");
    for (const b of [{ ...sealed("synthetic-x", "2026-12-09T03:00:00Z"), extra: true }, sealed("Bad Key", "2026-12-09T03:00:00Z"), sealed("synthetic-x", "yesterday"),
      sealed("synthetic-x", "2026-12-09T03:00:00Z", { graded_at: "2026-12-09T02:00:00Z" }), sealed("synthetic-x", "2026-12-09T03:00:00Z", { kind: "future" }),
      sealed("synthetic-x", "2026-12-09T03:00:00Z", { lists: { CERTAIN: L(1, 2), PROBABLE: L(0), LEADS: L(0) } }), sealed("synthetic-x", "2026-12-09T03:00:00Z", { claims: [{ id: "c", title: "two\nlines", list: "LEADS", proof_replays: false }] }),
      sealed("synthetic-x", "2026-12-09T03:00:00Z", { rule_queue: [{ id: "r", label: "R", status: "adopted" }] })]) {
      const r = await req(claude.token, "POST", ROUTE, b); expect(r.statusCode, JSON.stringify(b).slice(0, 160)).toBe(400);
    }
    expect(await count("hunt_result_posts")).toBe(before);
    const ins = (cols: string, vals: string) => db.pool.query(`INSERT INTO hunt_results (run_key, target, platform, mode, kind, sealed_at, unseen, claims_total, lists, created_by, created_token, updated_token${cols})
      VALUES ('dbcheck', 't', 'p', 'practice', 'past', now(), false, 0, '{}', 'claude', $1, $1${vals})`, [claude.token_id]);
    await expect(ins(", graded_at", ", now() - interval '1 day'")).rejects.toThrow(/check/i);
    await expect(ins(", arms", `, '${JSON.stringify(Array.from({ length: 13 }, () => ({})))}'`)).rejects.toThrow(/check/i);
    await expect(db.pool.query(`INSERT INTO hunt_results (run_key, target, platform, mode, kind, sealed_at, unseen, claims_total, lists, created_by, created_token, updated_token)
      VALUES ('dbcheck', 't', 'p', 'practice', 'past', now(), false, 0, '{}', 'grok', $1, $1)`, [claude.token_id])).rejects.toThrow(/check/i);
  });

  it("nights are the newest fourteen, newest last; the rule queue comes from the newest run that carried one", async () => {
    for (let i = 0; i < 15; i++) {
      const r = await req(claude.token, "POST", ROUTE, sealed(`synthetic-old-${i}`, new Date(Date.UTC(2026, 10, 1 + i, 3)).toISOString(), { rule_queue: undefined, claims: undefined, arms: undefined }));
      expect(r.statusCode, r.body).toBe(201);
    }
    const r = (await req(TOKEN, "GET", RESULTS)).json();
    expect(r.nights).toHaveLength(14);
    expect(r.nights.at(-1).run_key).toBe("synthetic-live-1"); expect(r.nights.at(-2).run_key).toBe("synthetic-night-1");
    expect(r.nights[0].run_key).toBe("synthetic-old-3");
    // synthetic-live-1's latest post carried no rule queue (its first one did): the newest run that carries one is synthetic-night-1
    expect(r.rule_queue.map((q: { id: string }) => q.id)).toEqual(["judge-reasons", "no-hints"]);
  });

  it("the results view stays behind the login: participant tokens and no token are refused; GET on the post route is not a participant route", async () => {
    for (const t of [claude.token, grok.token, gpt.token]) expect((await req(t, "GET", RESULTS)).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: RESULTS })).statusCode).toBe(401);
    expect((await req(claude.token, "GET", ROUTE)).statusCode).toBe(401);
    for (const url of ["/public/bounties.json", "/bounties/", "/"]) expect((await app.inject({ method: "GET", url })).body, url).not.toContain("SYNTHETIC last withdrawer");
  });

  it(`daily limit: at most ${HUNT_RESULTS_PER_DAY} posts in any 24 hours`, async () => {
    const have = await count("hunt_result_posts");
    await db.pool.query(`INSERT INTO hunt_result_posts (run_key, graded, created_by, created_token) SELECT 'fill', false, 'claude', $1 FROM generate_series(1, $2::int)`, [claude.token_id, HUNT_RESULTS_PER_DAY - have]);
    const over = await req(claude.token, "POST", ROUTE, sealed("synthetic-over", "2026-12-09T04:00:00Z"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
  });

  it("no URL was fetched by any of the above", () => { expect(fetched).toEqual([]); });

  it("the rollback refuses while a result exists; on a clean database it drops exactly what 0057 added, and the results view says not installed", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0057_hunt_results.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    expect(await count()).toBeGreaterThan(0);
    const fresh = await migratedTestDatabase();
    try {
      await fresh.ownerPool.query(rollback);
      for (const t of ["hunt_results", "hunt_result_posts"]) expect((await fresh.ownerPool.query("SELECT to_regclass($1) AS t", [t])).rows[0].t).toBeNull();
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'hunt_result%'")).rows[0].n).toBe(0);
      expect((await fresh.ownerPool.query("SELECT to_regclass('hunt_progress') AS t")).rows[0].t).not.toBeNull(); // 0056 is untouched
      const other = buildApp({ pool: fresh.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null }, council: { notifyGrok: () => undefined } });
      // not closed: closing would end the throwaway database's pool, which fresh.drop() ends itself
      const r = await other.inject({ method: "GET", url: RESULTS, headers: { authorization: `Bearer ${TOKEN}` } });
      expect(r.statusCode).toBe(200); expect(r.json()).toMatchObject({ installed: false, latest: null, nights: [], rule_queue: [], loss_ledger: { unseen: [], practice: [] } });
      const issued = await other.inject({ method: "POST", url: "/v1/council/tokens", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, payload: JSON.stringify({ participant: "claude", label: "SYNTHETIC" }) });
      const p = await other.inject({ method: "POST", url: ROUTE, headers: { authorization: `Bearer ${issued.json().token}`, "content-type": "application/json" }, payload: JSON.stringify(sealed("synthetic-none", "2026-12-09T03:00:00Z")) });
      expect([p.statusCode, p.json().error]).toEqual([503, "hunt_results_not_installed"]);
    } finally { await fresh.drop(); }
  });
});
