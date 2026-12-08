import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import type { HttpGet } from "../bounties/http.js";
import { SUGGESTIONS_PER_DAY } from "../bounties/suggestions.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Suggested bounties (migration 0053) over real Postgres. SYNTHETIC suggestions only, example.* URLs. Covers Grok's #3 test list:
 * auth (owner and claude cannot POST, grok can), dedupe on URL, the 50-a-day limit, approve and reject for the owner only (a
 * participant token cannot decide), and that no URL is ever fetched (the bounty HTTP client records every call; it must stay empty).
 * Plus: approve goes through the normal intake (an x-scout observation and a programme), decisions are final, rows cannot be
 * deleted or rewritten, capability gaps are served, and the rollback restores the catalog.
 * Since 0055 (X feed) a posted entry goes straight into the intake (status 'listed'); the approve / reject path is exercised on rows
 * stored the 0053 way ('suggested', inserted directly), which must keep working. The X-feed rules are in x-feed.integration.test.ts.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const ROUTE = "/v1/council/participant/bounty-suggestions";

describe.skipIf(skipIntegration)("bounty suggestions (0053)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}` }); expect(r.statusCode, r.body).toBe(201); return r.json() as { token: string; token_id: string }; };
  const body = (i: number | string, over: Record<string, unknown> = {}) => ({ title: `SYNTHETIC contest ${i}`, url: `https://contests.example/c/${i}`, source_url: `https://x.com/scout/status/${i}`, platform: "Example",
    max_reward_text: "up to $40,000", scope_summary: "SYNTHETIC: Vault.sol", code_url: `https://github.com/example/c${i}`, deadline: "2026-12-31", kind: "contract", needed_capability: "rust-anchor", ...over });
  let grok: { token: string; token_id: string }; let claude: { token: string; token_id: string };

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined } });
    await app.ready();
    grok = await issue("grok"); claude = await issue("claude");
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0053; x-scout is a disabled source with no collector", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0053_bounty_suggestions.sql");
    expect((await db.ownerPool.query("SELECT kind, authority, enabled, access_status FROM bounty_sources WHERE source_key = 'x-scout'")).rows).toEqual([{ kind: "social", authority: 5, enabled: false, access_status: "manual_only" }]);
    const uncommented = await db.ownerPool.query(`SELECT a.attname FROM pg_attribute a WHERE a.attrelid IN ('bounty_suggestions'::regclass, 'bounty_scout_runs'::regclass) AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL`);
    expect(uncommented.rows).toEqual([]);
  });

  it("auth: the owner token and claude's participant token cannot POST; no token is 401; grok can", async () => {
    expect((await app.inject({ method: "POST", url: ROUTE, headers: { "content-type": "application/json" }, payload: JSON.stringify(body("a")) })).statusCode).toBe(401);
    expect((await req(TOKEN, "POST", ROUTE, body("a"))).statusCode).toBe(401); // the operator token is refused on participant routes
    const c = await req(claude.token, "POST", ROUTE, body("a"));
    expect([c.statusCode, c.json().error]).toEqual([403, "participant_not_allowed"]);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_suggestions")).rows[0].n).toBe(0);
    const g = await req(grok.token, "POST", ROUTE, body("a"));
    expect(g.statusCode, g.body).toBe(201);
    // 0055: no approve step, the entry is on the list at once
    expect(g.json()).toMatchObject({ duplicate: false, suggestion: { status: "listed", source: "x-scout", created_by: "grok", deadline: "2026-12-31", needed_capability: "rust-anchor", coverage: { covered: false } }, programme: { matched_existing: false } });
  });

  it("a bad body is 400 and stores nothing", async () => {
    for (const b of [{ ...body("bad"), url: "file:///etc/passwd" }, { ...body("bad"), extra: true }, { ...body("bad"), kind: "mobile" }]) {
      const r = await req(grok.token, "POST", ROUTE, b); expect(r.statusCode, JSON.stringify(b)).toBe(400);
    }
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_suggestions WHERE title LIKE '%bad%'")).rows[0].n).toBe(0);
  });

  it("dedupe on url: the same URL (also with tracking parameters, a fragment or a trailing slash) returns the first row, not a new one", async () => {
    const first = (await req(grok.token, "POST", ROUTE, body("d"))).json().suggestion.id;
    for (const url of ["https://contests.example/c/d", "https://CONTESTS.example/c/d/", "https://contests.example/c/d?utm_source=x#top"]) {
      const r = await req(grok.token, "POST", ROUTE, body("d", { url, title: "SYNTHETIC renamed" }));
      expect([r.statusCode, r.json().duplicate, r.json().suggestion.id, r.json().suggestion.title], url).toEqual([200, true, first, "SYNTHETIC contest d"]);
    }
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_suggestions WHERE url_key = 'https://contests.example/c/d'")).rows[0].n).toBe(1);
  });

  it(`rate limit: at most ${SUGGESTIONS_PER_DAY} in any 24 hours; older rows do not count; a duplicate is still answered`, async () => {
    const have = (await db.pool.query("SELECT count(*)::int AS n FROM bounty_suggestions")).rows[0].n as number;
    // fill to the limit directly (rows of the last 24 hours), plus some 25 hours old that must not count
    for (let i = have; i < SUGGESTIONS_PER_DAY; i += 1) await db.pool.query(`INSERT INTO bounty_suggestions (title, url, url_key, source_url, platform, max_reward_text, scope_summary, kind, needed_capability, created_by, created_token)
      VALUES ('SYNTHETIC fill', $1, $1, 'https://x.com/s/status/9', 'Example', '', '', 'other', 'web-api-auth', 'grok', $2)`, [`https://fill.example/${i}`, grok.token_id]);
    const over = await req(grok.token, "POST", ROUTE, body("over"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
    expect((await req(grok.token, "POST", ROUTE, body("d"))).statusCode).toBe(200); // a duplicate stores nothing, so it is not refused
    await db.ownerPool.query("ALTER TABLE bounty_suggestions DISABLE TRIGGER bounty_suggestions_before_update");
    await db.ownerPool.query("UPDATE bounty_suggestions SET created_at = now() - interval '25 hours' WHERE url LIKE 'https://fill.example/%' AND url_key IN (SELECT url_key FROM bounty_suggestions WHERE url LIKE 'https://fill.example/%' ORDER BY url_key LIMIT 1)");
    await db.ownerPool.query("ALTER TABLE bounty_suggestions ENABLE TRIGGER bounty_suggestions_before_update");
    expect((await req(grok.token, "POST", ROUTE, body("over"))).statusCode).toBe(201);
    expect((await req(grok.token, "POST", ROUTE, body("over2"))).statusCode).toBe(429);
  });

  // rows stored the 0053 way: still waiting for the owner's approval
  const legacy = async (i: string) => (await db.ownerPool.query(`INSERT INTO bounty_suggestions (title, url, url_key, source_url, platform, max_reward_text, scope_summary, code_url, deadline, kind, needed_capability, created_by, created_token, created_at)
    VALUES ($1, $2, $2, $3, 'Example', 'up to $40,000', 'SYNTHETIC: Vault.sol', NULL, '2026-12-31', 'contract', 'rust-anchor', 'grok', $4, now() - interval '30 hours') RETURNING id`,
    [`SYNTHETIC legacy ${i}`, `https://contests.example/legacy/${i}`, `https://x.com/scout/status/legacy-${i}`, grok.token_id])).rows[0].id as string;
  let legacyA = ""; let legacyD = "";

  it("approve and reject: owner only; participant tokens cannot list or decide", async () => {
    legacyA = await legacy("a"); legacyD = await legacy("d");
    const id = legacyA;
    for (const t of [grok.token, claude.token]) {
      expect((await req(t, "POST", `/v1/bounties/suggestions/${id}/approve`, {})).statusCode).toBe(401);
      expect((await req(t, "POST", `/v1/bounties/suggestions/${id}/reject`, {})).statusCode).toBe(401);
      expect((await req(t, "GET", "/v1/bounties/suggestions")).statusCode).toBe(401);
    }
    expect((await app.inject({ method: "POST", url: `/v1/bounties/suggestions/${id}/approve`, payload: {} })).statusCode).toBe(401);
    expect((await db.pool.query("SELECT status FROM bounty_suggestions WHERE id = $1", [id])).rows[0].status).toBe("suggested");
  });

  it("approve hands the suggestion to the normal intake (x-scout observation, a programme on the board); the decision is final", async () => {
    const id = legacyA;
    const r = await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/approve`, { note: "SYNTHETIC ok" });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ status: "approved", decided_by: "operator", decision_note: "SYNTHETIC ok" });
    const programId = r.json().program_id as string;
    const obs = (await db.pool.query("SELECT source_key, source_ref, source_url FROM bounty_observations WHERE program_id = $1", [programId])).rows;
    expect(obs).toEqual([{ source_key: "x-scout", source_ref: `x-scout:${id}`, source_url: "https://x.com/scout/status/legacy-a" }]);
    const detail = await req(TOKEN, "GET", `/v1/bounties/${programId}`);
    expect(detail.statusCode).toBe(200);
    const again = await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/reject`, {});
    expect([again.statusCode, again.json().error]).toEqual([409, "invalid_state"]);
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/approve`, {})).statusCode).toBe(409);
  });

  it("reject keeps the row; a missing id is 404; rows cannot be deleted and the scout's fields cannot change", async () => {
    const id = legacyD;
    // a listed (0055) entry cannot be approved or rejected: it is already on the list; it can be dismissed
    const listed = (await db.pool.query("SELECT id FROM bounty_suggestions WHERE url_key = 'https://contests.example/c/d'")).rows[0].id as string;
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${listed}/approve`, {})).statusCode).toBe(409);
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/dismiss`, {})).statusCode).toBe(409); // a waiting 0053 row is rejected, not dismissed
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/reject`, { note: "two\nlines" })).statusCode).toBe(400);
    const r = await req(TOKEN, "POST", `/v1/bounties/suggestions/${id}/reject`, { note: "SYNTHETIC not a security bounty" });
    expect([r.statusCode, r.json().status, r.json().program_id, r.json().decision_note]).toEqual([200, "rejected", null, "SYNTHETIC not a security bounty"]);
    expect((await req(TOKEN, "POST", "/v1/bounties/suggestions/0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11/approve", {})).statusCode).toBe(404);
    // the trigger refuses even the owner; the runtime role is refused earlier still (no DELETE grant) when tests run as it
    await expect(db.ownerPool.query("DELETE FROM bounty_suggestions WHERE id = $1", [id])).rejects.toThrow(/kept/);
    await expect(db.pool.query("DELETE FROM bounty_suggestions WHERE id = $1", [id])).rejects.toThrow(/kept|permission denied/);
    const open = (await db.pool.query("SELECT id FROM bounty_suggestions WHERE status = 'listed' LIMIT 1")).rows[0].id as string;
    await expect(db.pool.query("UPDATE bounty_suggestions SET url = 'https://evil.example/' WHERE id = $1", [open])).rejects.toThrow(/cannot change/);
  });

  it("the owner list carries coverage and capability gaps, with proposal due", async () => {
    const r = await req(TOKEN, "GET", "/v1/bounties/suggestions");
    expect(r.statusCode).toBe(200);
    const j = r.json() as { items: Array<{ coverage: { covered: boolean } }>; gaps: Array<{ capability: string; count: number; proposal_due: boolean }> };
    expect(j.items.length).toBeGreaterThan(SUGGESTIONS_PER_DAY);
    const gap = j.gaps.find((g) => g.capability === "web-api-auth")!;
    expect(gap.count).toBeGreaterThanOrEqual(3); expect(gap.proposal_due).toBe(true);
    expect((await req(TOKEN, "GET", "/v1/bounties/suggestions?status=rejected")).json().items.map((x: { status: string }) => x.status)).toEqual(["rejected"]);
  });

  it("grok reads back its suggestions with the owner's reasons; claude cannot", async () => {
    const g = await req(grok.token, "GET", `${ROUTE}?status=rejected`);
    expect(g.statusCode).toBe(200);
    expect(g.json().items).toEqual([expect.objectContaining({ url: "https://contests.example/legacy/d", status: "rejected", decision_note: "SYNTHETIC not a security bounty" })]);
    expect(Object.keys(g.json().items[0]).sort()).toEqual(["created_at", "decided_at", "decision_note", "id", "needed_capability", "status", "title", "url"]);
    expect((await req(claude.token, "GET", ROUTE)).statusCode).toBe(403);
    expect((await req(TOKEN, "GET", ROUTE)).statusCode).toBe(401);
  });

  it("scout runs: grok only, append-only, 24 a day, shown to the owner (last 30) with the suggestions", async () => {
    const run = (over: Record<string, unknown> = {}) => ({ started_at: "2026-12-05T07:00:00Z", finished_at: "2026-12-05T07:02:00Z", queries: ["SYNTHETIC bug bounty launch"], posts_seen: 84, candidates: 5, kept: 3,
      dropped: [{ url: "https://x.com/s/status/7", reason: "SYNTHETIC not a security bounty" }], suggestions: [], next_run_at: "2026-12-06T07:00:00Z", ...over });
    expect((await req(claude.token, "POST", "/v1/council/participant/scout-runs", run())).statusCode).toBe(403);
    expect((await req(TOKEN, "POST", "/v1/council/participant/scout-runs", run())).statusCode).toBe(401);
    expect((await req(grok.token, "POST", "/v1/council/participant/scout-runs", run({ status: "failed" }))).statusCode).toBe(400);
    const ok = await req(grok.token, "POST", "/v1/council/participant/scout-runs", run());
    expect(ok.statusCode, ok.body).toBe(201);
    const failed = await req(grok.token, "POST", "/v1/council/participant/scout-runs", run({ status: "failed", error: "SYNTHETIC X search timed out", kept: 0 }));
    expect(failed.statusCode).toBe(201);
    await expect(db.ownerPool.query("UPDATE bounty_scout_runs SET kept = 99")).rejects.toThrow(/append-only/);
    await expect(db.ownerPool.query("DELETE FROM bounty_scout_runs")).rejects.toThrow(/append-only/);
    await expect(db.pool.query("UPDATE bounty_scout_runs SET kept = 99")).rejects.toThrow(/append-only|permission denied/);
    await expect(db.pool.query("DELETE FROM bounty_scout_runs")).rejects.toThrow(/append-only|permission denied/);
    for (let i = 2; i < 24; i += 1) expect((await req(grok.token, "POST", "/v1/council/participant/scout-runs", run())).statusCode).toBe(201);
    const over = await req(grok.token, "POST", "/v1/council/participant/scout-runs", run());
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
    const panel = await req(TOKEN, "GET", "/v1/bounties/scout");
    expect(panel.statusCode).toBe(200);
    const p = panel.json() as { runs: Array<{ status: string; error: string | null; dropped: unknown[] }>; items: Array<{ status: string; next: string }>; gaps: unknown[] };
    expect(p.runs).toHaveLength(24); expect(p.runs.some((r) => r.status === "failed" && r.error === "SYNTHETIC X search timed out")).toBe(true);
    expect(p.items.find((x) => x.status === "approved")!.next).toBe("in the intake");
    expect(p.items.find((x) => x.status === "rejected")!.next).toBe("none");
    for (const t of [grok.token, claude.token]) expect((await req(t, "GET", "/v1/bounties/scout")).statusCode).toBe(401);
  });

  it("no URL was fetched by any of the above (submit, dedupe, approve, reject, list)", () => {
    expect(fetched).toEqual([]);
  });

  it("the rollback refuses while an approved suggestion is recorded; on a clean database it drops exactly what 0053 added", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0053_bounty_suggestions.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    const fresh = await migratedTestDatabase();
    try {
      // 0055 builds on 0053: it is rolled back first (it refuses nothing on a clean database)
      await fresh.ownerPool.query(readFileSync(join(REPO_ROOT, "db/rollbacks/0055_x_bounty_feed.rollback.sql"), "utf8"));
      await fresh.ownerPool.query(rollback);
      expect((await fresh.ownerPool.query("SELECT to_regclass('bounty_suggestions') AS a, to_regclass('bounty_scout_runs') AS b")).rows[0]).toEqual({ a: null, b: null });
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM bounty_sources WHERE source_key = 'x-scout'")).rows[0].n).toBe(0);
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'bounty_suggestions%' OR proname LIKE 'bounty_scout_runs%'")).rows[0].n).toBe(0);
    } finally { await fresh.drop(); }
  });
});
