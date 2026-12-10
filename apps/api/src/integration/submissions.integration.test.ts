import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import type { HttpGet } from "../bounties/http.js";
import { SUBMISSIONS_PER_DAY } from "../bounties/submissions.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Submissions (migration 0058) over real Postgres. INVENTED sample packages only. Covers: auth on every route (only claude's
 * participant token reaches the four worker routes; grok, gpt, the owner token and no token are refused; participant tokens cannot
 * reach the owner routes), the strict live-only body, create-only (replace while ready, 409 after; the reply never carries the text;
 * the worker cannot set a status), the owner's list (no text), detail (full text) and status flow with its refusals, the outcomes feed
 * (closed and unextracted only, full report and proof), the acknowledgement (lesson stored, report and proof wiped in the same step,
 * all or nothing, idempotent, never an open one), the lessons route, the database guard without the routes, nothing public, nothing
 * fetched, the daily limit and the rollback.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const POST = "/v1/council/participant/submissions";
const FEED = "/v1/council/participant/outcomes";
const ACK = "/v1/council/participant/outcomes/ack";
const LESSONS = "/v1/council/participant/lessons";
const LIST = "/v1/hunts/submissions";
const REPORT = "SAMPLE-REPORT-TEXT: the invented vault rounds down on the last withdrawal.\nSteps: 1. deposit 2. withdraw";
const PROOF = "SAMPLE-PROOF-TEXT: [PASS] test_sample_rounding() (gas: 1)";

describe.skipIf(skipIntegration)("submissions (0058)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const owner = (method: "GET" | "POST", url: string, body?: unknown) => req(TOKEN, method, url, body);
  const issue = async (participant: string) => { const r = await owner("POST", "/v1/council/tokens", { participant, label: `SAMPLE ${participant}` }); expect(r.statusCode, r.body).toBe(201); return r.json() as { token: string; token_id: string }; };
  const pkg = (package_key: string, over: Record<string, unknown> = {}) => ({ mode: "live", package_key, programme: "SAMPLE Vault Protocol", platform: "SampleBounty",
    title: `SAMPLE ${package_key}: last withdrawer is short-paid`, summary: "SAMPLE: rounding leaves the last withdrawer short", bug_class: "rounding", amount_at_risk_usd: 12500,
    report_text: REPORT, proof_text: PROOF, ...over });
  const act = (key: string, action: string, body: unknown = {}) => owner("POST", `${LIST}/${key}/${action}`, body);
  const row = async (key: string) => (await db.pool.query("SELECT * FROM hunt_submissions WHERE package_key = $1", [key])).rows[0];
  let claude: { token: string; token_id: string }; let claude2: { token: string; token_id: string }; let grok: { token: string; token_id: string }; let gpt: { token: string; token_id: string };

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined, limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }) } });
    await app.ready();
    claude = await issue("claude"); claude2 = await issue("claude"); grok = await issue("grok"); gpt = await issue("gpt");
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0058; both tables and every column carry a comment", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0058_hunt_submissions.sql");
    for (const t of ["hunt_submissions", "hunt_submission_events"]) expect((await db.ownerPool.query(`SELECT obj_description('${t}'::regclass, 'pg_class') AS c`)).rows[0].c).toMatch(/never public/i);
    const uncommented = await db.ownerPool.query("SELECT a.attrelid::regclass::text AS t, a.attname FROM pg_attribute a WHERE a.attrelid IN ('hunt_submissions'::regclass, 'hunt_submission_events'::regclass) AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL");
    expect(uncommented.rows).toEqual([]);
  });

  it("with nothing stored the owner's list is installed and empty; the feed and the lessons are empty", async () => {
    const r = await owner("GET", LIST);
    expect(r.statusCode).toBe(200); expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.json()).toMatchObject({ installed: true, counts: { ready: 0, waiting: 0, closed: 0, paid_usd: 0 }, items: [] });
    expect((await req(claude.token, "GET", FEED)).json()).toEqual({ items: [] });
    expect((await req(claude.token, "GET", LESSONS)).json()).toEqual({ items: [] });
  });

  it("auth: only claude's participant token reaches the worker routes; no token and the owner token are 401; grok and gpt are 403", async () => {
    const b = pkg("sample-auth-1");
    for (const [m, u, body] of [["POST", POST, b], ["GET", FEED, undefined], ["POST", ACK, { items: [{ package_key: "sample-auth-1", lesson_text: "L" }] }], ["GET", LESSONS, undefined]] as const) {
      expect((await app.inject({ method: m, url: u, ...(body ? { headers: { "content-type": "application/json" }, payload: JSON.stringify(body) } : {}) })).statusCode, `${m} ${u}`).toBe(401);
      expect((await owner(m, u, body)).statusCode, `owner ${m} ${u}`).toBe(401);
      for (const t of [grok, gpt]) { const r = await req(t.token, m, u, body); expect([r.statusCode, r.json().error], `${m} ${u}`).toEqual([403, "participant_not_allowed"]); }
    }
    expect((await db.pool.query("SELECT count(*)::int AS n FROM hunt_submissions")).rows[0].n).toBe(0);
  });

  it("the owner routes stay behind the login: participant tokens and no token are refused", async () => {
    for (const [m, u] of [["GET", LIST], ["GET", `${LIST}/sample-auth-1`], ["POST", `${LIST}/sample-auth-1/sent`]] as const) {
      expect((await app.inject({ method: m, url: u })).statusCode, `${m} ${u}`).toBe(401);
      for (const t of [claude, grok, gpt]) expect((await req(t.token, m, u, m === "POST" ? { sent_on: "2026-12-09" } : undefined)).statusCode, `${m} ${u}`).toBe(401);
    }
  });

  it("claude creates a package (201); the reply carries no text; the owner's list has no text, the detail has all of it", async () => {
    const c = await req(claude.token, "POST", POST, pkg("sample-a"));
    expect(c.statusCode, c.body).toBe(201);
    expect(Object.keys(c.json()).sort()).toEqual(["created", "package_key", "posts", "status", "updated_at"]);
    expect(c.json()).toMatchObject({ package_key: "sample-a", created: true, status: "ready", posts: 1 });
    expect(c.body).not.toContain("SAMPLE-REPORT-TEXT"); expect(c.body).not.toContain("SAMPLE-PROOF-TEXT");
    const l = await owner("GET", LIST);
    expect(l.body).not.toContain("SAMPLE-REPORT-TEXT"); expect(l.body).not.toContain("SAMPLE-PROOF-TEXT");
    expect(l.json().counts).toEqual({ ready: 1, waiting: 0, closed: 0, paid_usd: 0 });
    expect(l.json().items[0]).toMatchObject({ package_key: "sample-a", status: "ready", has_report: true, has_proof: true, days_waiting: 0, amount_at_risk_usd: 12500 });
    expect(l.json().items[0]).not.toHaveProperty("report_text");
    const d = await owner("GET", `${LIST}/sample-a`);
    expect(d.statusCode).toBe(200); expect(d.headers["cache-control"]).toBe("no-store");
    expect(d.json()).toMatchObject({ report_text: REPORT, proof_text: PROOF, lesson_text: null, events: [{ event: "created", to_status: "ready", by_who: "claude" }] });
    expect((await owner("GET", `${LIST}/sample-none`)).statusCode).toBe(404);
    expect((await owner("GET", `${LIST}/BAD KEY`)).statusCode).toBe(400);
  });

  it("validation: a practice body, unknown fields, a status from the worker and bad values are 400 and store nothing", async () => {
    for (const over of [{ mode: "practice" }, { mode: undefined }, { status: "paid" }, { paid_usd: 10 }, { extracted_at: "2026-12-09T00:00:00Z" }, { package_key: "Bad Key" },
      { bug_class: "Access Control" }, { title: "a\nb" }, { report_text: "x".repeat(200_001) }, { bounty_program_id: "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11" }]) {
      const r = await req(claude2.token, "POST", POST, pkg("sample-bad", over));
      expect(r.statusCode, JSON.stringify(Object.keys(over))).toBe(400);
      expect(r.body).not.toContain("SAMPLE-REPORT-TEXT");
    }
    expect(await row("sample-bad")).toBeUndefined();
  });

  it("create-only: a repeat post replaces the package while ready; once sent it is 409 and nothing changes", async () => {
    const r = await req(claude.token, "POST", POST, pkg("sample-a", { summary: "SAMPLE: corrected one-liner", report_text: `${REPORT}\nv2` }));
    expect(r.statusCode, r.body).toBe(201); expect(r.json()).toMatchObject({ created: false, posts: 2, status: "ready" });
    expect((await row("sample-a")).report_text).toBe(`${REPORT}\nv2`);
    expect((await act("sample-a", "sent", { sent_on: "2026-12-09", platform_ref: "SAMPLE-REF-1" })).statusCode).toBe(200);
    const again = await req(claude.token, "POST", POST, pkg("sample-a", { summary: "SAMPLE: should not land" }));
    expect([again.statusCode, again.json().error]).toEqual([409, "package_not_ready"]);
    expect((await row("sample-a")).summary).toBe("SAMPLE: corrected one-liner");
    expect((await row("sample-a")).status).toBe("sent");
  });

  it("the owner's flow: no outcome before sent; more information, then paid; closed is final; bad bodies are 400", async () => {
    expect((await req(claude.token, "POST", POST, pkg("sample-b"))).statusCode).toBe(201);
    for (const a of ["paid", "duplicate", "rejected", "more_info"]) {
      const r = await act("sample-b", a, a === "paid" ? { paid_usd: 10 } : a === "rejected" ? { reason: "x" } : {});
      expect([r.statusCode, r.json().error], a).toEqual([409, "invalid_transition"]);
      expect(r.json().message).toMatch(/I sent it/);
    }
    expect((await act("sample-b", "sent", {})).statusCode).toBe(400);
    expect((await act("sample-b", "sent", { sent_on: "2099-01-01" })).statusCode).toBe(400);
    expect((await act("sample-b", "explode", {})).statusCode).toBe(400);
    expect((await act("sample-b", "sent", { sent_on: "2026-12-01" })).json()).toMatchObject({ status: "sent", sent_on: "2026-12-01" });
    expect((await act("sample-b", "not_sending", { reason: "x" })).statusCode).toBe(409);
    expect((await act("sample-b", "more_info", { note: "SAMPLE: they asked for a clearer proof" })).json()).toMatchObject({ status: "more_info" });
    expect((await act("sample-b", "sent", { sent_on: "2026-12-05", platform_ref: "SAMPLE-REF-2" })).json()).toMatchObject({ status: "sent", sent_on: "2026-12-01", platform_ref: "SAMPLE-REF-2" });
    expect((await act("sample-b", "paid", {})).statusCode).toBe(400);
    expect((await act("sample-b", "paid", { paid_usd: 2500, outcome_on: "2026-11-30" })).statusCode).toBe(400); // before it was sent
    expect((await act("sample-b", "paid", { paid_usd: 2500, outcome_on: "2026-12-08" })).json()).toMatchObject({ status: "paid", paid_usd: 2500, outcome_on: "2026-12-08", days_waiting: null });
    for (const [a, b] of [["rejected", { reason: "x" }], ["sent", { sent_on: "2026-12-09" }], ["duplicate", {}]] as const) expect((await act("sample-b", a, b)).statusCode, a).toBe(409);
    const d = (await owner("GET", `${LIST}/sample-b`)).json();
    expect(d.events.map((e: { event: string; to_status: string }) => `${e.event}:${e.to_status}`)).toEqual(["created:ready", "status:sent", "status:more_info", "status:sent", "status:paid"]);
    expect(JSON.stringify(d.events)).not.toContain("SAMPLE-REPORT-TEXT");
    // ready -> not sending needs a reason; rejected needs a reason
    expect((await req(claude.token, "POST", POST, pkg("sample-c"))).statusCode).toBe(201);
    expect((await act("sample-c", "not_sending", {})).statusCode).toBe(400);
    expect((await act("sample-c", "not_sending", { reason: "SAMPLE: out of scope on reflection" })).json()).toMatchObject({ status: "not_sending", sent_on: null });
    expect((await req(claude.token, "POST", POST, pkg("sample-d"))).statusCode).toBe(201);
    await act("sample-d", "sent", { sent_on: "2026-12-02" });
    expect((await act("sample-d", "rejected", {})).statusCode).toBe(400);
    expect((await act("sample-d", "rejected", { reason: "SAMPLE: known issue" })).json()).toMatchObject({ status: "rejected", outcome_reason: "SAMPLE: known issue" });
    expect((await req(claude.token, "POST", POST, pkg("sample-e"))).statusCode).toBe(201);
    await act("sample-e", "sent", { sent_on: "2026-12-03" });
    expect((await act("sample-e", "duplicate", { reason: "SAMPLE: reported before" })).json()).toMatchObject({ status: "duplicate" });
    expect((await owner("GET", LIST)).json().counts).toEqual({ ready: 0, waiting: 1, closed: 4, paid_usd: 2500 });
  });

  it("the outcomes feed: closed and not yet extracted only, report and proof included; open ones never appear", async () => {
    const r = await req(claude.token, "GET", FEED);
    expect(r.statusCode).toBe(200); expect(r.headers["cache-control"]).toBe("no-store");
    const items = r.json().items as Array<Record<string, unknown>>;
    expect(items.map((x) => x.package_key).sort()).toEqual(["sample-b", "sample-c", "sample-d", "sample-e"]);
    expect(items.find((x) => x.package_key === "sample-b")).toMatchObject({ outcome: "paid", paid_usd: 2500, amount_at_risk_usd: 12500, bug_class: "rounding", sent_on: "2026-12-01", outcome_on: "2026-12-08", report_text: REPORT, proof_text: PROOF });
    expect(items.find((x) => x.package_key === "sample-c")).toMatchObject({ outcome: "not_sending", reason: "SAMPLE: out of scope on reflection", sent_on: null });
    expect(items.find((x) => x.package_key === "sample-d")).toMatchObject({ outcome: "rejected", reason: "SAMPLE: known issue" });
    expect(items.some((x) => x.package_key === "sample-a")).toBe(false); // sent, still open
  });

  it("acknowledge: an open key is refused (409) and nothing changes, an unknown key is 404, a bad body is 400", async () => {
    const open = await req(claude.token, "POST", ACK, { items: [{ package_key: "sample-d", lesson_text: "L" }, { package_key: "sample-a", lesson_text: "L" }] });
    expect([open.statusCode, open.json().error]).toEqual([409, "not_closed"]);
    expect((await row("sample-d")).report_text).toBe(REPORT); expect((await row("sample-d")).extracted_at).toBeNull();
    expect((await row("sample-a")).report_text).not.toBeNull();
    const unknown = await req(claude.token, "POST", ACK, { items: [{ package_key: "sample-d", lesson_text: "L" }, { package_key: "sample-zzz", lesson_text: "L" }] });
    expect(unknown.statusCode).toBe(404); expect((await row("sample-d")).extracted_at).toBeNull();
    for (const b of [{}, { items: [] }, { items: [{ package_key: "sample-d" }] }, { items: [{ package_key: "sample-d", lesson_text: "L", reduce: false }] }]) expect((await req(claude.token, "POST", ACK, b)).statusCode).toBe(400);
  });

  it("acknowledge stores the lesson and, in the same step, wipes the report and the proof; the summary stays; a retry is safe", async () => {
    const lesson = "SAMPLE LESSON: root cause = rounding toward the user on the last share; rejected as a known issue; the gate should have read the known-issues list.";
    const r = await req(claude.token, "POST", ACK, { items: [{ package_key: "sample-d", lesson_text: lesson }, { package_key: "sample-b", lesson_text: "SAMPLE LESSON B" }] });
    expect(r.statusCode, r.body).toBe(200); expect(r.json()).toEqual({ acknowledged: ["sample-d", "sample-b"], already: [] });
    const d = await row("sample-d");
    expect([d.report_text, d.proof_text, d.lesson_text, d.summary, d.title, d.status]).toEqual([null, null, lesson, "SAMPLE: rounding leaves the last withdrawer short", "SAMPLE sample-d: last withdrawer is short-paid", "rejected"]);
    expect(d.extracted_at).not.toBeNull(); expect(d.reduced_at?.getTime()).toBe(d.extracted_at.getTime());
    const again = await req(claude.token, "POST", ACK, { items: [{ package_key: "sample-d", lesson_text: "SAMPLE: must not replace" }] });
    expect(again.json()).toEqual({ acknowledged: [], already: ["sample-d"] });
    expect((await row("sample-d")).lesson_text).toBe(lesson);
    const feed = (await req(claude.token, "GET", FEED)).json().items.map((x: { package_key: string }) => x.package_key).sort();
    expect(feed).toEqual(["sample-c", "sample-e"]);
    const det = (await owner("GET", `${LIST}/sample-d`)).json();
    expect(det).toMatchObject({ report_text: null, proof_text: null, has_report: false, lesson_text: lesson });
    expect(det.events.at(-1)).toMatchObject({ event: "extracted", by_who: "claude" });
    // an extracted, reduced submission never changes again
    expect((await act("sample-d", "paid", { paid_usd: 1 })).statusCode).toBe(409);
    await expect(db.pool.query("UPDATE hunt_submissions SET report_text = 'SAMPLE refill' WHERE package_key = 'sample-d'")).rejects.toThrow(/never changes again/);
  });

  it("the lessons route returns every stored lesson (no report or proof text)", async () => {
    const r = await req(claude.token, "GET", LESSONS);
    expect(r.statusCode).toBe(200); expect(r.headers["cache-control"]).toBe("no-store");
    const items = r.json().items as Array<Record<string, unknown>>;
    expect(items.map((x) => x.package_key)).toEqual(["sample-b", "sample-d"]); // acknowledged together: in insert order
    expect(items[1]).toMatchObject({ bug_class: "rounding", outcome: "rejected", reason: "SAMPLE: known issue", amount_at_risk_usd: 12500 });
    expect(Object.keys(items[0]!).sort()).toEqual(["amount_at_risk_usd", "bug_class", "lesson_text", "outcome", "outcome_on", "package_key", "paid_usd", "platform", "reason"]);
    expect(r.body).not.toContain("SAMPLE-REPORT-TEXT"); expect(r.body).not.toContain("SAMPLE-PROOF-TEXT");
  });

  it("the database guards the same rules without the routes", async () => {
    const ins = (status: string) => db.pool.query("INSERT INTO hunt_submissions (package_key, programme, platform, title, summary, bug_class, status, created_by, created_token) VALUES ('sample-db', 'P', 'X', 'T', 'S', 'x', $1, 'claude', $2)", [status, claude.token_id]);
    await expect(ins("paid")).rejects.toThrow(); await expect(ins("sent")).rejects.toThrow();
    await expect(db.pool.query("INSERT INTO hunt_submissions (package_key, programme, platform, title, summary, bug_class, created_by, created_token) VALUES ('sample-db', 'P', 'X', 'T', 'S', 'x', 'grok', $1)", [claude.token_id])).rejects.toThrow(/check/i);
    // an open submission is never reduced or extracted; a ready one gets no outcome; reduction needs extraction
    await expect(db.pool.query("UPDATE hunt_submissions SET extracted_at = now(), reduced_at = now(), lesson_text = 'x', report_text = NULL, proof_text = NULL WHERE package_key = 'sample-a'")).rejects.toThrow(/check/i);
    await expect(db.pool.query("UPDATE hunt_submissions SET report_text = NULL, reduced_at = now() WHERE package_key = 'sample-e'")).rejects.toThrow(/only while it is ready/);
    await expect(db.pool.query("UPDATE hunt_submissions SET reduced_at = now() WHERE package_key = 'sample-e'")).rejects.toThrow(/check/i);
    await expect(db.pool.query("UPDATE hunt_submissions SET lesson_text = 'x' WHERE package_key = 'sample-e'")).rejects.toThrow();
    await expect(db.pool.query("UPDATE hunt_submissions SET status = 'ready', sent_on = NULL, outcome_on = NULL, outcome_reason = NULL WHERE package_key = 'sample-e'")).rejects.toThrow(/closed and final/);
    await expect(db.pool.query("UPDATE hunt_submissions SET extracted_at = now(), reduced_at = now(), lesson_text = 'x' WHERE package_key = 'sample-e'")).rejects.toThrow(); // texts not wiped
    await expect(db.pool.query("UPDATE hunt_submissions SET summary = 'changed' WHERE package_key = 'sample-a'")).rejects.toThrow(/only while it is ready/);
    await expect(db.ownerPool.query("DELETE FROM hunt_submissions WHERE package_key = 'sample-c'")).rejects.toThrow(/never deleted/);
    await expect(db.ownerPool.query("DELETE FROM hunt_submission_events")).rejects.toThrow(/append-only/);
    await expect(db.ownerPool.query("UPDATE hunt_submission_events SET note = 'x'")).rejects.toThrow(/append-only/);
  });

  it("the run key links a package to its run: optional, stored and listed, fixed once sent, unchanged by the acknowledgement, checked by the database", async () => {
    const r = await req(claude.token, "POST", POST, pkg("sample-run-1", { run_key: "sample-2026-12-09.vault" }));
    expect(r.statusCode, r.body).toBe(201);
    const items = (await owner("GET", LIST)).json().items as Array<{ package_key: string; run_key: string | null }>;
    expect(items.find((x) => x.package_key === "sample-run-1")!.run_key).toBe("sample-2026-12-09.vault");
    expect(items.find((x) => x.package_key === "sample-a")!.run_key).toBeNull();
    // a replacement while ready may change it; a bad key is 400 and changes nothing
    expect((await req(claude.token, "POST", POST, pkg("sample-run-1", { run_key: "Bad Key" }))).statusCode).toBe(400);
    expect((await req(claude.token, "POST", POST, pkg("sample-run-1", { run_key: "sample-2026-12-09.vault-b" }))).statusCode).toBe(201);
    expect((await row("sample-run-1")).run_key).toBe("sample-2026-12-09.vault-b");
    await expect(db.pool.query("UPDATE hunt_submissions SET run_key = 'ab' WHERE package_key = 'sample-run-1'")).rejects.toThrow(/check/i);
    expect((await act("sample-run-1", "sent", { sent_on: "2026-12-09" })).statusCode).toBe(200);
    await expect(db.pool.query("UPDATE hunt_submissions SET run_key = 'sample-other-run' WHERE package_key = 'sample-run-1'")).rejects.toThrow(/only while it is ready/);
    await expect(db.pool.query("UPDATE hunt_submissions SET run_key = 'sample-other-run' WHERE package_key = 'sample-b'")).rejects.toThrow(/never changes again/);
  });

  it("nothing is public: the public feed and pages never carry a package", async () => {
    for (const url of ["/public/bounties.json", "/bounties/", "/bounties/tv", "/", "/hub/"]) {
      const r = await app.inject({ method: "GET", url });
      expect(r.body, url).not.toContain("SAMPLE-REPORT-TEXT"); expect(r.body, url).not.toContain("sample-a");
    }
    expect((await owner("GET", "/v1/hunts/results")).body).not.toContain("SAMPLE-REPORT-TEXT");
  });

  it(`daily limit: at most ${SUBMISSIONS_PER_DAY} posts in any 24 hours`, async () => {
    const have = (await db.pool.query("SELECT count(*)::int AS n FROM hunt_submission_events WHERE by_who = 'claude' AND event IN ('created', 'replaced')")).rows[0].n as number;
    await db.pool.query(`INSERT INTO hunt_submission_events (package_key, event, from_status, to_status, by_who, token_id) SELECT 'sample-c', 'replaced', 'ready', 'ready', 'claude', $1 FROM generate_series(1, $2::int)`, [claude.token_id, SUBMISSIONS_PER_DAY - have]);
    const over = await req(claude2.token, "POST", POST, pkg("sample-over"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
    expect(await row("sample-over")).toBeUndefined();
  });

  it("no URL was fetched by any of the above", () => { expect(fetched).toEqual([]); });

  it("the rollback refuses while a submission exists; on a clean database it drops exactly what 0058 added, and the list says not installed", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0058_hunt_submissions.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    const fresh = await migratedTestDatabase();
    try {
      await fresh.ownerPool.query(rollback);
      for (const t of ["hunt_submissions", "hunt_submission_events"]) expect((await fresh.ownerPool.query("SELECT to_regclass($1) AS t", [t])).rows[0].t).toBeNull();
      expect((await fresh.ownerPool.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'hunt_submission%'")).rows[0].n).toBe(0);
      expect((await fresh.ownerPool.query("SELECT to_regclass('hunt_results') AS t")).rows[0].t).not.toBeNull(); // 0057 is untouched
      const other = buildApp({ pool: fresh.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null }, council: { notifyGrok: () => undefined } });
      const r = await other.inject({ method: "GET", url: LIST, headers: { authorization: `Bearer ${TOKEN}` } });
      expect(r.statusCode).toBe(200); expect(r.json()).toMatchObject({ installed: false, items: [] });
      const issued = await other.inject({ method: "POST", url: "/v1/council/tokens", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, payload: JSON.stringify({ participant: "claude", label: "SAMPLE" }) });
      const p = await other.inject({ method: "POST", url: POST, headers: { authorization: `Bearer ${issued.json().token}`, "content-type": "application/json" }, payload: JSON.stringify(pkg("sample-none")) });
      expect([p.statusCode, p.json().error]).toEqual([503, "submissions_not_installed"]);
    } finally { await fresh.drop(); }
  });
});
