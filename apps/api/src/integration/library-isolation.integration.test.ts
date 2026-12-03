import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { registerBrainRoutes } from "../brain/brain.js";
import { canaryFor, checkArmDataSources, LIBRARY_TABLE, runArmGuarded } from "../library/isolation.js";
import { assertIntegrationConfigured, migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

/**
 * KISO-1 over real Postgres: a disposable database migrated with every file in db/migrations stands for an A0 (no-library) arm's
 * database. Its non-empty tables are enumerated the way the arm_data_sources check needs; a canary library table is then planted and the
 * same check must refuse before any engine starts. Also: GET /v1/brain/library serves the generated record without touching the database.
 */
describe.skipIf(skipIntegration)("KISO-1 over real Postgres: the library-absent check on an arm database", () => {
  let db: TestDatabase; let app: FastifyInstance; const TOKEN = randomBytes(36).toString("base64url");
  // the arm database is enumerated and the canary planted as its owner: the restricted runtime role (TEST_RUNTIME_ROLE=1) may neither
  // create a table nor read one it was not granted, and the check must see every table, granted or not
  const tables = async () => {
    const names = (await db.ownerPool.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).rows.map((r) => r.t);
    const out: Array<{ name: string; rows: number }> = [];
    for (const n of names) out.push({ name: n, rows: Number((await db.ownerPool.query<{ c: string }>(`SELECT count(*)::text AS c FROM "${n}"`)).rows[0]!.c) });
    return out;
  };
  const migrations = () => readdirSync(join(REPO_ROOT, "db/migrations")).filter((f) => f.endsWith(".sql")).map((f) => ({ path: `db/migrations/${f}`, text: readFileSync(join(REPO_ROOT, "db/migrations", f), "utf8") }));
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    app = Fastify({ logger: false }); registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 })); registerBrainRoutes(app, db.pool); await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the repository's migrations create no library table; the clean arm passes and its engine runs", async () => {
    const t = await tables(); expect(t.filter((x) => LIBRARY_TABLE.test(x.name))).toEqual([]);
    const declared = { mounts: [], tables: t.filter((x) => x.rows > 0).map((x) => x.name) };
    let started = 0; const log: string[] = [];
    const r = await runArmGuarded(checkArmDataSources({ tree: [], mounts: [], tables: t, migrations: migrations() }, declared, []), async () => { started++; }, (l) => log.push(l));
    expect(r.ran).toBe(true); expect(started).toBe(1); expect(r.check.arm_data_sources.library).toBe("absent");
  });
  it("a planted canary library table is refused before any engine runs; the refusal is logged", async () => {
    const before = await tables(); const declared = { mounts: [], tables: before.filter((x) => x.rows > 0).map((x) => x.name) };
    await db.ownerPool.query("CREATE TABLE library_entries (id text PRIMARY KEY, body text NOT NULL)");
    await db.ownerPool.query("INSERT INTO library_entries VALUES ($1, $2)", ["kiso-canary", canaryFor("kiso-1-db")]);
    let started = 0; const log: string[] = [];
    const r = await runArmGuarded(checkArmDataSources({ tree: [], mounts: [], tables: await tables(), migrations: migrations() }, declared, []), async () => { started++; }, (l) => log.push(l));
    expect(r.ran).toBe(false); expect(started).toBe(0);
    expect(r.check.refusals).toContain("library table library_entries has 1 rows");
    expect(log.some((l) => /REFUSED before any engine ran: library table library_entries/.test(l))).toBe(true);
    await db.ownerPool.query("DROP TABLE library_entries");
  });
  it("GET /v1/brain/library serves the generated record (no library table is read or needed)", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/brain/library", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(r.statusCode).toBe(200); const j = r.json() as { version: string; map: unknown[]; summary: { entries: number } };
    expect(j.version).toBe("agentsmith-library-view/1"); expect(j.map.length).toBeGreaterThan(0); expect(j.summary.entries).toBeGreaterThan(0);
    expect((await tables()).filter((x) => LIBRARY_TABLE.test(x.name))).toEqual([]);
  });
});
