import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import type { HttpGet } from "../bounties/http.js";
import { HUNT_PROGRESS_PER_DAY } from "../bounties/hunt-progress.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Live hunt progress (migration 0056) over real Postgres. SYNTHETIC events only. Covers: auth (only claude's participant token may
 * POST; grok, gpt, the owner token and no token are refused), validation in the route and in the database, append-only, the owner
 * route GET /v1/hunts/live (running run, counts, stages, stale flag, done moves it to last_finished, next_run_at only in the future),
 * that participant tokens cannot read it, that nothing is fetched, the daily limit and the rollback.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const ROUTE = "/v1/council/participant/hunt-progress";
const LIVE = "/v1/hunts/live";

describe.skipIf(skipIntegration)("live hunt progress (0056)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}` }); expect(r.statusCode, r.body).toBe(201); return r.json() as { token: string; token_id: string }; };
  const event = (stage: string, over: Record<string, unknown> = {}) => ({ run_key: "synthetic-run-1", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice", stage, message: `SYNTHETIC ${stage}`, ...over });
  const count = async () => (await db.pool.query("SELECT count(*)::int AS n FROM hunt_progress")).rows[0].n as number;
  // the 20-minute stale rule needs old events: the test moves created_at back as the owner, with the guard trigger off for that statement
  const age = async (runKey: string, minutes: number) => {
    await db.ownerPool.query("ALTER TABLE hunt_progress DISABLE TRIGGER hunt_progress_no_change");
    await db.ownerPool.query("UPDATE hunt_progress SET created_at = created_at - make_interval(mins => $2) WHERE run_key = $1", [runKey, minutes]);
    await db.ownerPool.query("ALTER TABLE hunt_progress ENABLE TRIGGER hunt_progress_no_change");
  };
  let claude: { token: string; token_id: string }; let grok: { token: string; token_id: string }; let gpt: { token: string; token_id: string };

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined } });
    await app.ready();
    claude = await issue("claude"); grok = await issue("grok"); gpt = await issue("gpt");
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0056; the table and every column carry a comment", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0056_hunt_progress.sql");
    expect((await db.ownerPool.query("SELECT obj_description('hunt_progress'::regclass, 'pg_class') AS c")).rows[0].c).toMatch(/never public/);
    const uncommented = await db.ownerPool.query("SELECT a.attname FROM pg_attribute a WHERE a.attrelid = 'hunt_progress'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL");
    expect(uncommented.rows).toEqual([]);
  });

  it("with no event, the live view is installed and empty", async () => {
    const r = await req(TOKEN, "GET", LIVE);
    expect(r.statusCode).toBe(200); expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.json()).toMatchObject({ installed: true, run: null, last_finished: null, next_run_at: null });
  });

  it("auth: no token and the owner token are 401; grok and gpt are 403; claude stores an event (201 { id, created_at })", async () => {
    expect((await app.inject({ method: "POST", url: ROUTE, headers: { "content-type": "application/json" }, payload: JSON.stringify(event("pick")) })).statusCode).toBe(401);
    expect((await req(TOKEN, "POST", ROUTE, event("pick"))).statusCode).toBe(401); // the operator token is refused on participant routes
    for (const t of [grok, gpt]) { const r = await req(t.token, "POST", ROUTE, event("pick")); expect([r.statusCode, r.json().error]).toEqual([403, "participant_not_allowed"]); }
    expect(await count()).toBe(0);
    const c = await req(claude.token, "POST", ROUTE, event("pick", { counts: { tokens: 1000 }, next_run_at: new Date(Date.now() + 86_400_000).toISOString() }));
    expect(c.statusCode, c.body).toBe(201);
    expect(Object.keys(c.json()).sort()).toEqual(["created_at", "id"]);
    expect(typeof c.json().id).toBe("number");
    expect((await db.pool.query("SELECT created_by, created_token FROM hunt_progress")).rows[0]).toEqual({ created_by: "claude", created_token: claude.token_id });
  });

  it("a bad body is 400 and stores nothing; the database refuses wrong counts even without the route", async () => {
    const before = await count();
    for (const b of [{ ...event("hunt"), extra: true }, event("submit"), event("hunt", { run_key: "Bad Key" }), event("hunt", { mode: "shadow" }), event("hunt", { message: "two\nlines" }),
      event("hunt", { message: "x".repeat(201) }), event("hunt", { counts: { bugs: 1 } }), event("hunt", { counts: { claims: -1 } }), event("hunt", { files_done: 1.5 }), event("hunt", { next_run_at: "soon" })]) {
      const r = await req(claude.token, "POST", ROUTE, b); expect(r.statusCode, JSON.stringify(b).slice(0, 120)).toBe(400);
    }
    expect(await count()).toBe(before);
    const ins = (counts: unknown) => db.pool.query(`INSERT INTO hunt_progress (run_key, target, platform, mode, stage, message, counts, created_by, created_token) VALUES ('dbcheck', 't', 'p', 'live', 'hunt', 'm', $1, 'claude', $2)`, [JSON.stringify(counts), claude.token_id]);
    for (const bad of [{ bugs: 1 }, { claims: -1 }, { claims: 1.5 }, { claims: "3" }]) await expect(ins(bad), JSON.stringify(bad)).rejects.toThrow(/count/);
    await expect(ins([])).rejects.toThrow(/check|object/i);
    await expect(db.pool.query(`INSERT INTO hunt_progress (run_key, target, platform, mode, stage, message, created_by, created_token) VALUES ('dbcheck', 't', 'p', 'live', 'hunt', 'm', 'grok', $1)`, [claude.token_id])).rejects.toThrow(/check/i);
    await expect(db.pool.query(`INSERT INTO hunt_progress (run_key, target, platform, mode, stage, message, created_by, created_token) VALUES ('dbcheck', 't', 'p', 'live', 'hunt', E'a\\nb', 'claude', $1)`, [claude.token_id])).rejects.toThrow(/check/i);
    expect(await count()).toBe(before);
  });

  it("the live view shows the running run: stage, latest counts, files, events oldest first and the stage timings", async () => {
    for (const [stage, over] of [["prepare", { files_total: 12 }], ["hunt", { counts: { claims: 1, leads: 3 }, files_done: 4 }], ["hunt", { counts: { claims: 2 }, files_done: 9 }], ["prove", { counts: { proven: 1 }, message: "SYNTHETIC replaying claim 1" }]] as const) {
      expect((await req(claude.token, "POST", ROUTE, event(stage, over))).statusCode).toBe(201);
    }
    const r = (await req(TOKEN, "GET", LIVE)).json();
    expect(r.installed).toBe(true);
    expect(r.run).toMatchObject({ run_key: "synthetic-run-1", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice", stage: "prove", stale: false,
      counts: { tokens: 1000, claims: 2, leads: 3, proven: 1 }, files_done: 9, files_total: 12 });
    expect(r.run.events.map((e: { stage: string }) => e.stage)).toEqual(["pick", "prepare", "hunt", "hunt", "prove"]);
    expect(r.run.events.at(-1).message).toBe("SYNTHETIC replaying claim 1");
    expect(r.run.stages.map((s: { stage: string }) => s.stage)).toEqual(["pick", "prepare", "hunt", "prove"]);
    expect(r.run.started_at <= r.run.last_at).toBe(true);
    expect(Date.parse(r.next_run_at)).toBeGreaterThan(Date.now());
    expect(r.last_finished).toBeNull();
  });

  it("stale after 20 minutes without an event; done moves the run to last_finished", async () => {
    await age("synthetic-run-1", 25);
    expect((await req(TOKEN, "GET", LIVE)).json().run).toMatchObject({ run_key: "synthetic-run-1", stale: true });
    expect((await req(claude.token, "POST", ROUTE, event("done", { message: "SYNTHETIC 2 claims, 1 proven" }))).statusCode).toBe(201);
    const r = (await req(TOKEN, "GET", LIVE)).json();
    expect(r.run).toBeNull();
    expect(r.last_finished).toMatchObject({ run_key: "synthetic-run-1", stage: "done", target: "SYNTHETIC Vault", counts: { tokens: 1000, claims: 2, leads: 3, proven: 1 }, message: "SYNTHETIC 2 claims, 1 proven" });
    // a new run is live again; a run silent for more than six hours is not
    expect((await req(claude.token, "POST", ROUTE, event("pick", { run_key: "synthetic-run-2", mode: "live" }))).statusCode).toBe(201);
    expect((await req(TOKEN, "GET", LIVE)).json().run).toMatchObject({ run_key: "synthetic-run-2", mode: "live", stage: "pick" });
    await age("synthetic-run-2", 6 * 60 + 5);
    expect((await req(TOKEN, "GET", LIVE)).json().run).toBeNull();
  });

  it("append-only: nothing can be updated or deleted", async () => {
    await expect(db.ownerPool.query("UPDATE hunt_progress SET message = 'x'")).rejects.toThrow(/append-only/);
    await expect(db.ownerPool.query("DELETE FROM hunt_progress")).rejects.toThrow(/append-only/);
    await expect(db.pool.query("UPDATE hunt_progress SET message = 'x'")).rejects.toThrow(/append-only|permission denied/);
    await expect(db.pool.query("DELETE FROM hunt_progress")).rejects.toThrow(/append-only|permission denied/);
  });

  it("the live view stays behind the login: participant tokens and no token are refused; GET on the post route is not a participant route", async () => {
    for (const t of [claude.token, grok.token, gpt.token]) expect((await req(t, "GET", LIVE)).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: LIVE })).statusCode).toBe(401);
    expect((await req(claude.token, "GET", ROUTE)).statusCode).toBe(401);
    for (const url of ["/public/bounties.json", "/bounties/", "/"]) expect((await app.inject({ method: "GET", url })).body, url).not.toContain("SYNTHETIC replaying");
  });

  it(`daily limit: at most ${HUNT_PROGRESS_PER_DAY} in any 24 hours`, async () => {
    const have = await count();
    await db.pool.query(`INSERT INTO hunt_progress (run_key, target, platform, mode, stage, message, created_by, created_token)
      SELECT 'fill', 'SYNTHETIC', 'Example', 'practice', 'hunt', 'fill', 'claude', $1 FROM generate_series(1, $2::int)`, [claude.token_id, HUNT_PROGRESS_PER_DAY - have]);
    const over = await req(claude.token, "POST", ROUTE, event("hunt"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
  });

  it("no URL was fetched by any of the above", () => { expect(fetched).toEqual([]); });

  it("the rollback refuses while an event exists; on a clean database it drops exactly what 0056 added, and the live view says not installed", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0056_hunt_progress.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    expect(await count()).toBeGreaterThan(0);
    const fresh = await migratedTestDatabase();
    try {
      await fresh.ownerPool.query(rollback);
      expect((await fresh.ownerPool.query("SELECT to_regclass('hunt_progress') AS t")).rows[0].t).toBeNull();
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'hunt_progress%'")).rows[0].n).toBe(0);
      expect((await fresh.ownerPool.query("SELECT to_regclass('hunt_reports') AS t")).rows[0].t).not.toBeNull(); // 0054 is untouched
      const other = buildApp({ pool: fresh.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null }, council: { notifyGrok: () => undefined } });
      // not closed: closing would end the throwaway database's pool, which fresh.drop() ends itself
      const r = await other.inject({ method: "GET", url: LIVE, headers: { authorization: `Bearer ${TOKEN}` } });
      expect(r.statusCode).toBe(200); expect(r.json()).toMatchObject({ installed: false, run: null, last_finished: null, next_run_at: null });
    } finally { await fresh.drop(); }
  });
});
