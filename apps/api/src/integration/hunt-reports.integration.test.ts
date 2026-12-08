import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import type { HttpGet } from "../bounties/http.js";
import { HUNT_REPORTS_PER_DAY } from "../bounties/hunt-reports.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Hunt reports (migration 0054) over real Postgres. SYNTHETIC reports only, example.* URLs. Covers: auth (only claude's participant
 * token may POST; grok, gpt, the owner token and no token are refused), validation in the route and in the database, append-only
 * versions (a newer version supersedes, nothing is updated or deleted), the 100-a-day limit, the owner routes (latest per bounty,
 * newest first; one bounty with its version history), that the reports never reach a public route, that no URL is fetched, and the
 * rollback.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const ROUTE = "/v1/council/participant/hunt-reports";
const SECRET_TEXT = "SYNTHETIC-UNSUBMITTED-DETAIL-7f3a";

describe.skipIf(skipIntegration)("hunt reports (0054)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}` }); expect(r.statusCode, r.body).toBe(201); return r.json() as { token: string; token_id: string }; };
  const claim = (over: Record<string, unknown> = {}) => ({ title: "SYNTHETIC withdraw twice", severity: "high", plain: `Someone can take the same money out twice. ${SECRET_TEXT}`, proof: "replayed", ...over });
  const body = (slug: string, over: Record<string, unknown> = {}) => ({ slug, title: `SYNTHETIC contest ${slug}`, platform: "Code4rena", contest_url: `https://contests.example/${slug}`, status: "hunting",
    pool_usd: 50000, est_payout_usd: null, summary: `SYNTHETIC summary for ${slug}. ${SECRET_TEXT}`, claims: [claim(), claim({ severity: "low", proof: "not_replayed", proof_command: "forge test --mt testTwice", est_payout_usd: 300, crowding: "probably found by many" })],
    tokens_used: 1000, ...over });
  const count = async () => (await db.pool.query("SELECT count(*)::int AS n FROM hunt_reports")).rows[0].n as number;
  let claude: { token: string; token_id: string }; let grok: { token: string; token_id: string }; let gpt: { token: string; token_id: string };

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined } });
    await app.ready();
    claude = await issue("claude"); grok = await issue("grok"); gpt = await issue("gpt");
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0054; the table and every column carry a comment", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0054_hunt_reports.sql");
    expect((await db.ownerPool.query("SELECT obj_description('hunt_reports'::regclass, 'pg_class') AS c")).rows[0].c).toMatch(/never public/);
    const uncommented = await db.ownerPool.query("SELECT a.attname FROM pg_attribute a WHERE a.attrelid = 'hunt_reports'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL");
    expect(uncommented.rows).toEqual([]);
  });

  it("auth: no token and the owner token are 401; grok and gpt are 403; claude stores version 1", async () => {
    expect((await app.inject({ method: "POST", url: ROUTE, headers: { "content-type": "application/json" }, payload: JSON.stringify(body("alpha")) })).statusCode).toBe(401);
    expect((await req(TOKEN, "POST", ROUTE, body("alpha"))).statusCode).toBe(401); // the operator token is refused on participant routes
    for (const t of [grok, gpt]) { const r = await req(t.token, "POST", ROUTE, body("alpha")); expect([r.statusCode, r.json().error]).toEqual([403, "participant_not_allowed"]); }
    expect(await count()).toBe(0);
    const c = await req(claude.token, "POST", ROUTE, body("alpha"));
    expect(c.statusCode, c.body).toBe(201);
    expect(c.json().report).toMatchObject({ slug: "alpha", version: 1, status: "hunting", pool_usd: 50000, est_payout_usd: null, created_by: "claude", proven_claims: 1, total_claims: 2, tokens_used: 1000 });
    expect((await db.pool.query("SELECT created_token FROM hunt_reports WHERE slug = 'alpha'")).rows[0].created_token).toBe(claude.token_id);
  });

  it("a bad body is 400 and stores nothing", async () => {
    const before = await count();
    for (const b of [{ ...body("bad"), contest_url: "file:///etc/passwd" }, { ...body("bad"), extra: true }, { ...body("bad"), status: "submitted" }, { ...body("bad"), slug: "Bad Slug" },
      { ...body("bad"), version: 7 }, { ...body("bad"), claims: [claim({ severity: "critical" })] }, { ...body("bad"), summary: "x".repeat(6001) }, { ...body("bad"), claims: Array.from({ length: 51 }, () => claim()) }]) {
      const r = await req(claude.token, "POST", ROUTE, b); expect(r.statusCode, JSON.stringify(b).slice(0, 120)).toBe(400);
    }
    expect(await count()).toBe(before);
  });

  it("the database refuses wrong shapes and out-of-order versions even without the route", async () => {
    const ins = (slug: string, version: number, claims: unknown, status = "hunting") => db.pool.query(`INSERT INTO hunt_reports (slug, version, title, platform, contest_url, status, summary, claims, created_by, created_token)
      VALUES ($1, $2, 'SYNTHETIC', 'Example', 'https://contests.example/x', $4, 'SYNTHETIC', $3, 'claude', $5)`, [slug, version, JSON.stringify(claims), status, claude.token_id]);
    await expect(ins("dbcheck", 2, [])).rejects.toThrow(/must be version 1/);
    for (const bad of [[{ ...claim(), severity: "critical" }], [{ ...claim(), extra: 1 }], [{ ...claim(), est_payout_usd: "lots" }], [{ ...claim(), est_payout_usd: -1 }], ["text"], [{ title: "t", severity: "high", proof: "replayed" }]]) {
      await expect(ins("dbcheck", 1, bad), JSON.stringify(bad)).rejects.toThrow(/claim 1/);
    }
    await expect(ins("dbcheck", 1, {})).rejects.toThrow(/must be an array/);
    await expect(ins("dbcheck", 1, [], "submitted")).rejects.toThrow(/check/i);
    await expect(db.pool.query(`INSERT INTO hunt_reports (slug, version, title, platform, contest_url, status, summary, created_by, created_token) VALUES ('dbcheck', 1, 't', 'p', 'https://e.example/', 'hunting', 's', 'grok', $1)`, [claude.token_id])).rejects.toThrow(/check/i);
    await expect(db.pool.query(`INSERT INTO hunt_reports (slug, version, title, platform, contest_url, status, summary, created_by, created_token) VALUES ('Db Check', 1, 't', 'p', 'https://e.example/', 'hunting', 's', 'claude', $1)`, [claude.token_id])).rejects.toThrow(/check/i);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM hunt_reports WHERE slug = 'dbcheck'")).rows[0].n).toBe(0);
  });

  it("append-only versions: a new POST for the same bounty is version 2 and supersedes; nothing can be updated or deleted", async () => {
    const v2 = await req(claude.token, "POST", ROUTE, body("alpha", { status: "ready_for_owner", est_payout_usd: 4000, summary: `SYNTHETIC alpha, second look. ${SECRET_TEXT}` }));
    expect([v2.statusCode, v2.json().report.version]).toEqual([201, 2]);
    expect((await req(claude.token, "POST", ROUTE, body("beta", { claims: [], status: "nothing_found" }))).json().report.version).toBe(1);
    expect((await db.pool.query("SELECT version FROM hunt_reports WHERE slug = 'alpha' ORDER BY version")).rows.map((r) => r.version)).toEqual([1, 2]);
    await expect(db.ownerPool.query("UPDATE hunt_reports SET status = 'nothing_found' WHERE slug = 'alpha'")).rejects.toThrow(/append-only/);
    await expect(db.ownerPool.query("DELETE FROM hunt_reports WHERE slug = 'alpha'")).rejects.toThrow(/append-only/);
    await expect(db.pool.query("UPDATE hunt_reports SET summary = 'x'")).rejects.toThrow(/append-only|permission denied/);
    await expect(db.pool.query("DELETE FROM hunt_reports")).rejects.toThrow(/append-only|permission denied/);
  });

  it("owner routes: the latest version per bounty, newest first; one bounty with its version history; 404 and 400", async () => {
    const list = await req(TOKEN, "GET", "/v1/bounties/reports");
    expect(list.statusCode).toBe(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    const items = list.json().items as Array<{ slug: string; version: number; status: string; est_payout_usd: number | null; claims: unknown[] }>;
    expect(items.map((r) => [r.slug, r.version])).toEqual([["beta", 1], ["alpha", 2]]);
    expect(items[1]).toMatchObject({ status: "ready_for_owner", est_payout_usd: 4000 });
    const one = await req(TOKEN, "GET", "/v1/bounties/reports/alpha");
    expect(one.statusCode).toBe(200);
    expect(one.json().report).toMatchObject({ slug: "alpha", version: 2 });
    expect(one.json().versions.map((v: { version: number; status: string; proven_claims: number; total_claims: number }) => [v.version, v.status, v.proven_claims, v.total_claims])).toEqual([[2, "ready_for_owner", 1, 2], [1, "hunting", 1, 2]]);
    expect((await req(TOKEN, "GET", "/v1/bounties/reports/nobody")).statusCode).toBe(404);
    expect((await req(TOKEN, "GET", "/v1/bounties/reports/Not%20A%20Slug")).statusCode).toBe(400);
  });

  it("the reports stay behind the login: participant tokens and no token cannot read them, and no public route carries them", async () => {
    for (const t of [claude.token, grok.token, gpt.token]) {
      expect((await req(t, "GET", "/v1/bounties/reports")).statusCode).toBe(401);
      expect((await req(t, "GET", "/v1/bounties/reports/alpha")).statusCode).toBe(401);
    }
    expect((await app.inject({ method: "GET", url: "/v1/bounties/reports" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/bounties/reports/alpha" })).statusCode).toBe(401);
    expect((await req(claude.token, "GET", ROUTE)).statusCode).toBe(401); // GET is not a participant route: the participant cannot read reports back
    for (const url of ["/public/bounties.json", "/bounties/", "/bounties/tv", "/"]) {
      const r = await app.inject({ method: "GET", url });
      expect(r.body, url).not.toContain(SECRET_TEXT); expect(r.body, url).not.toContain("SYNTHETIC alpha");
    }
  });

  it(`daily limit: at most ${HUNT_REPORTS_PER_DAY} in any 24 hours; older rows do not count`, async () => {
    const have = await count();
    for (let i = have; i < HUNT_REPORTS_PER_DAY; i += 1) await db.pool.query(`INSERT INTO hunt_reports (slug, version, title, platform, contest_url, status, summary, created_by, created_token)
      VALUES ($1, 1, 'SYNTHETIC fill', 'Example', 'https://contests.example/fill', 'hunting', 'SYNTHETIC', 'claude', $2)`, [`fill-${i}`, claude.token_id]);
    const over = await req(claude.token, "POST", ROUTE, body("over"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
    await db.ownerPool.query("ALTER TABLE hunt_reports DISABLE TRIGGER hunt_reports_no_change");
    await db.ownerPool.query("UPDATE hunt_reports SET created_at = now() - interval '25 hours' WHERE slug = 'fill-99'");
    await db.ownerPool.query("ALTER TABLE hunt_reports ENABLE TRIGGER hunt_reports_no_change");
    expect((await req(claude.token, "POST", ROUTE, body("over"))).statusCode).toBe(201);
    expect((await req(claude.token, "POST", ROUTE, body("over2"))).statusCode).toBe(429);
  });

  it("no URL was fetched by any of the above", () => { expect(fetched).toEqual([]); });

  it("the rollback refuses while a report exists; on a clean database it drops exactly what 0054 added", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0054_hunt_reports.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    expect(await count()).toBeGreaterThan(0);
    const fresh = await migratedTestDatabase();
    try {
      await fresh.ownerPool.query(rollback);
      expect((await fresh.ownerPool.query("SELECT to_regclass('hunt_reports') AS t")).rows[0].t).toBeNull();
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'hunt_reports%'")).rows[0].n).toBe(0);
      expect((await fresh.ownerPool.query("SELECT to_regclass('bounty_suggestions') AS t")).rows[0].t).not.toBeNull(); // 0053 is untouched
    } finally { await fresh.drop(); }
  });
});
