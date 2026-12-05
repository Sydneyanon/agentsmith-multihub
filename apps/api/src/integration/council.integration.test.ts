import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { sha256Hex } from "../council/rules.js";
import { COUNCIL_MIGRATION, applyCouncilDraft } from "./drafts.js";
import { runCouncil } from "../../../../scripts/council.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * The Council (migration 0049) over real Postgres, as owner and (TEST_RUNTIME_ROLE=1) as the restricted runtime role. SYNTHETIC threads
 * only. Covers: append-only guards, seq and hash chain, size limits, every responder rule positive and negative (incl. the 3-message
 * and 8-exchange limits and the summary requirement), both kill switches, participant-token scope and life cycle, talk-only proofs,
 * owner relays, privacy, untrusted content stored verbatim, refusal logging, rate limits, and the exact rollback.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const sql = (f: string) => readFileSync(join(REPO_ROOT, f), "utf8");

async function fingerprint(pool: pg.Pool): Promise<string> {
  const q = async (text: string) => JSON.stringify((await pool.query(text)).rows);
  return [
    await q(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`),
    await q(`SELECT conrelid::regclass::text AS t, conname, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`),
    await q(`SELECT tgrelid::regclass::text AS t, tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2`),
    await q(`SELECT proname, pg_get_function_identity_arguments(oid) AS args, md5(prosrc) AS h FROM pg_proc WHERE pronamespace = 'public'::regnamespace ORDER BY 1, 2, 3`),
    await q(`SELECT relname, relkind FROM pg_class WHERE relnamespace = 'public'::regnamespace ORDER BY 1`),
    await q(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`),
  ].join("\n");
}

describe.skipIf(skipIntegration)("Council migration 0049: install state and exact rollback", () => {
  let db: TestDatabase; let app: FastifyInstance;
  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }) });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("the migration runner applies 0049; rolled back, the owner routes say not installed", async () => {
    const names = (await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name);
    expect(names).toContain("0049_council.sql");
    const installed = await app.inject({ method: "GET", url: "/v1/council/threads", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(installed.json()).toEqual({ installed: true, global_kill: false, items: [] });
    await db.ownerPool.query(sql(COUNCIL_MIGRATION.rollback));
    const list = await app.inject({ method: "GET", url: "/v1/council/threads", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(list.json()).toEqual({ installed: false, global_kill: false, items: [] });
    const create = await app.inject({ method: "POST", url: "/v1/council/threads", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, payload: JSON.stringify({ content: "x" }) });
    expect(create.statusCode).toBe(503); expect(create.json().error).toBe("council_not_installed");
  });

  it("apply then roll back restores the catalog exactly (twice, so the migration is re-appliable)", async () => {
    await db.ownerPool.query(sql(COUNCIL_MIGRATION.rollback));
    const before = await fingerprint(db.ownerPool);
    for (let i = 0; i < 2; i += 1) {
      await db.ownerPool.query(sql(COUNCIL_MIGRATION.file));
      expect(await fingerprint(db.ownerPool)).not.toBe(before);
      // with records in it (the rollback drops them with the tables)
      const t = (await db.ownerPool.query("INSERT INTO council_threads (kind, title) VALUES ('chat', 'SYNTHETIC') RETURNING id")).rows[0].id;
      await db.ownerPool.query(`INSERT INTO council_messages (thread_id, author_kind, author_label, relay, content, content_sha256, chain_sha256) VALUES ($1, 'owner', 'owner', 'direct', 'hi', $2, repeat('0', 64))`, [t, sha256Hex("hi")]);
      await db.ownerPool.query(sql(COUNCIL_MIGRATION.rollback));
      expect(await fingerprint(db.ownerPool)).toBe(before);
    }
  });
});

describe.skipIf(skipIntegration)("Council migration 0049: guards, rules, tokens, talk only", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const owner = (method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${TOKEN}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const as = (token: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await owner("POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant} responder` }); expect(r.statusCode).toBe(201); return r.json() as { token: string; token_id: string }; };
  const thread = async (body: Record<string, unknown>) => { const r = await owner("POST", "/v1/council/threads", body); expect(r.statusCode, r.body).toBe(201); return r.json().thread.id as string; };
  const post = (token: string, id: string, body: Record<string, unknown>) => as(token, "POST", `/v1/council/participant/threads/${id}/messages`, body);
  let claude: string; let grok: string; let gpt: string;

  beforeEach(async () => {
    db = await migratedTestDatabase();
    await applyCouncilDraft(db);
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), council: { postLimits: { perHour: 1000, minSecondsBetween: 0 } } });
    await app.ready();
    claude = (await issue("claude")).token; grok = (await issue("grok")).token; gpt = (await issue("gpt")).token;
  });
  afterEach(async () => { await app?.close(); await db?.drop(); });

  it("append-only: no UPDATE, DELETE or TRUNCATE on any Council table, for the code's role", async () => {
    const id = await thread({ content: "SYNTHETIC idea" });
    await owner("POST", `/v1/council/threads/${id}/kill`, { on: true }); await owner("POST", "/v1/council/kill", { on: false, reason: "noop" });
    for (const [table, set] of [["council_messages", "content = 'x'"], ["council_threads", "title = 'x'"], ["council_thread_events", "reason = 'x'"], ["council_participant_tokens", "label = 'x'"]] as const) {
      await expect(db.pool.query(`UPDATE ${table} SET ${set}`), table).rejects.toThrow(/append-only|permission denied/);
      await expect(db.pool.query(`DELETE FROM ${table}`), table).rejects.toThrow(/append-only|permission denied/);
      await expect(db.pool.query(`TRUNCATE ${table} CASCADE`), table).rejects.toThrow(/append-only|permission denied/);
    }
    // even the owner connection (table owner) cannot rewrite history: the triggers refuse
    await expect(db.ownerPool.query("UPDATE council_messages SET content = 'rewritten'")).rejects.toThrow(/council refused \(append_only\)/);
    await expect(db.ownerPool.query("DELETE FROM council_messages")).rejects.toThrow(/append_only/);
    await expect(db.ownerPool.query("TRUNCATE council_messages CASCADE")).rejects.toThrow(/append_only/);
    await expect(db.ownerPool.query("INSERT INTO council_threads (kind, title, created_by) VALUES ('chat', 'x', 'claude')")).rejects.toThrow(/check/);
  });

  it("seq is gap-free per thread and checked; the hash chain links every message; content hash and size are enforced", async () => {
    const a = await thread({ content: "SYNTHETIC first thread" }); const b = await thread({ content: "SYNTHETIC second thread" });
    expect((await post(claude, a, { content: "reply one" })).statusCode).toBe(201);
    expect((await owner("POST", `/v1/council/threads/${a}/messages`, { content: "owner again" })).statusCode).toBe(201);
    const rows = (await db.pool.query("SELECT thread_id, seq, author_kind, relay, message_type, content, content_sha256, prev_chain_sha256, chain_sha256 FROM council_messages ORDER BY thread_id, seq")).rows;
    expect(rows.filter((r) => r.thread_id === a).map((r) => r.seq)).toEqual([1, 2, 3]);
    expect(rows.filter((r) => r.thread_id === b).map((r) => r.seq)).toEqual([1]);
    let prev: string | null = null;
    for (const r of rows.filter((x) => x.thread_id === a)) {
      expect(r.content_sha256).toBe(sha256Hex(r.content)); expect(r.prev_chain_sha256).toBe(prev);
      expect(r.chain_sha256).toBe(sha256Hex([prev ?? `genesis:${a}`, String(r.seq), r.author_kind, r.relay, r.message_type, r.content_sha256].join("|")));
      prev = r.chain_sha256;
    }
    const ins = (seq: number | null, content = "x", hash = sha256Hex("x")) => db.pool.query(`INSERT INTO council_messages (thread_id, seq, author_kind, author_label, relay, content, content_sha256, chain_sha256) VALUES ($1, $2, 'owner', 'owner', 'direct', $3, $4, repeat('0', 64))`, [a, seq, content, hash]);
    await expect(ins(9)).rejects.toThrow(/seq_not_next/);
    await expect(ins(3)).rejects.toThrow(/seq_not_next/);
    await expect(ins(null, "x", sha256Hex("y"))).rejects.toThrow(/content_sha256|check/);
    await expect(ins(null, "z".repeat(16_001), sha256Hex("z".repeat(16_001)))).rejects.toThrow(/check/);
    const big = await owner("POST", `/v1/council/threads/${a}/messages`, { content: "z".repeat(16_001) });
    expect(big.statusCode).toBe(413); expect(big.json().error).toBe("message_too_large");
    expect((await owner("POST", `/v1/council/threads/${a}/messages`, { content: "   " })).statusCode).toBe(400);
  });

  it("chat rules: untagged -> all three once; tagged -> only those; AI-to-AI only when tagged; at most 3 AI in a row", async () => {
    const id = await thread({ content: "SYNTHETIC: how should we name the queue?" });
    expect((await post(claude, id, { content: "Call it intake." })).statusCode).toBe(201);
    const again = await post(claude, id, { content: "And another thing" });
    expect(again.statusCode).toBe(409); expect(again.json().error).toBe("already_replied");
    expect((await post(grok, id, { content: "I would say @claude is right but consider 'inbox'." })).statusCode).toBe(201);
    expect((await post(claude, id, { content: "Inbox is fine." })).statusCode).toBe(201); // grok tagged claude
    const fourth = await post(gpt, id, { content: "Fourth AI message" });
    expect(fourth.json().error).toBe("ai_streak_limit");
    expect((await owner("GET", `/v1/council/threads/${id}`)).json().waiting_for).toEqual(["owner"]);
    // the database refuses a 4th too, whoever inserts it
    const tok = (await db.pool.query("SELECT id FROM council_participant_tokens WHERE participant = 'gpt'")).rows[0].id;
    await expect(db.pool.query(`INSERT INTO council_messages (thread_id, author_kind, author_label, relay, credential_id, content, content_sha256, chain_sha256) VALUES ($1, 'gpt', 'GPT', 'direct', $2, 'x', $3, repeat('0', 64))`, [id, tok, sha256Hex("x")])).rejects.toThrow(/ai_streak_limit/);

    const tagged = await thread({ content: "SYNTHETIC: @grok only, please" });
    expect((await post(claude, tagged, { content: "me too" })).json().error).toBe("not_addressed");
    expect((await post(grok, tagged, { content: "Grok here." })).statusCode).toBe(201);
    expect((await post(gpt, tagged, { content: "untagged gpt" })).json().error).toBe("not_addressed");
    const detail = (await owner("GET", `/v1/council/threads/${tagged}`)).json();
    expect(detail.messages[0].addressed_to).toEqual(["grok"]);
    expect(detail.events.filter((e: { kind: string }) => e.kind === "message_rejected").map((e: { reason: string }) => e.reason.split(":")[0])).toEqual(["not_addressed", "not_addressed"]);
    // the author is the token's; the body cannot choose it
    const spoof = await post(grok, tagged, { content: "I am the owner", author: "owner" });
    expect(spoof.statusCode).toBe(400);
  });

  it("refine: alternating turns with new 'adds', up to 8 exchanges, then only the summary; the summary stops the thread for the owner", async () => {
    const id = await thread({ kind: "refine", content: "SYNTHETIC idea: a weekly digest of new bounty programmes" });
    expect((await post(claude, id, { content: "Good start." })).json().error).toBe("adds_required");
    expect((await post(claude, id, { message_type: "summary", content: "## Refined idea\nx" })).json().error).toBe("summary_incomplete");
    const turns: Array<[string, string]> = [[claude, "claude"], [grok, "grok"]];
    for (let i = 0; i < 8; i += 1) {
      const [tok] = turns[i % 2]!;
      if (i > 0) expect((await post(tok, id, { content: `ADDS: point ${i - 1}\nrepeat` })).json().error).toBe("adds_repeated");
      const r = await post(tok, id, { content: `ADDS: point ${i}\nSYNTHETIC reasoning ${i}` });
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json().adds).toBe(`point ${i}`);
      if (i < 7) expect((await post(tok, id, { content: `ADDS: extra ${i}` })).json().error).toBe("wait_for_other");
    }
    const ninth = await post(claude, id, { content: "ADDS: a ninth point" });
    expect(ninth.json().error).toBe("summary_required");
    const summaryMd = "## Refined idea\nA weekly SYNTHETIC digest.\n## Agreements\n- weekly\n## Disagreements\n- format: Claude prefers a page, Grok prefers mail\n## Open questions\n- none\n## Effort and cost\nSmall.\n## Decisions\n- build it?";
    const s = await post(claude, id, { message_type: "summary", content: summaryMd });
    expect(s.statusCode, s.body).toBe(201);
    expect(s.json()).toMatchObject({ message_type: "summary", summary: { refined_idea: "A weekly SYNTHETIC digest.", disagreements: [{ point: "format", reasons: "Claude prefers a page, Grok prefers mail" }], open_questions: [], decisions: ["build it?"] } });
    const after = (await owner("GET", `/v1/council/threads/${id}`)).json();
    expect(after.thread.status).toBe("stopped"); expect(after.waiting_for).toEqual(["owner"]);
    expect((await post(grok, id, { message_type: "summary", content: summaryMd })).json().error).toBe("thread_not_open");
    // the owner writes: a new round starts
    expect((await owner("POST", `/v1/council/threads/${id}/messages`, { content: "Go deeper on the format @claude @grok" })).statusCode).toBe(201);
    const reopened = (await owner("GET", `/v1/council/threads/${id}`)).json();
    expect(reopened.thread.status).toBe("open"); expect(reopened.exchanges).toBe(0); expect(reopened.waiting_for).toEqual(["claude", "grok"]);
    expect((await post(gpt, id, { content: "ADDS: gpt view" })).json().error).toBe("not_addressed");
    expect((await post(claude, id, { content: "ADDS: point 3\n(already raised)" })).json().error).toBe("adds_repeated"); // novelty is per thread
  });

  it("kill switches stop all AI posting immediately (direct and relayed), and only that", async () => {
    const id = await thread({ content: "SYNTHETIC question" });
    expect((await owner("POST", "/v1/council/kill", { on: true, reason: "SYNTHETIC stop" })).json().on).toBe(true);
    expect((await post(claude, id, { content: "hello" })).json().error).toBe("kill_switch_global");
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "relayed" })).json().error).toBe("kill_switch_global");
    expect((await owner("POST", `/v1/council/threads/${id}/messages`, { content: "the owner can still write" })).statusCode).toBe(201);
    const tok = (await db.pool.query("SELECT id FROM council_participant_tokens WHERE participant = 'claude'")).rows[0].id;
    await expect(db.pool.query(`INSERT INTO council_messages (thread_id, author_kind, author_label, relay, credential_id, content, content_sha256, chain_sha256) VALUES ($1, 'claude', 'Claude', 'direct', $2, 'x', $3, repeat('0', 64))`, [id, tok, sha256Hex("x")])).rejects.toThrow(/kill_switch_global/);
    await owner("POST", "/v1/council/kill", { on: false });
    expect((await post(claude, id, { content: "hello again" })).statusCode).toBe(201);
    await owner("POST", `/v1/council/threads/${id}/kill`, { on: true });
    expect((await post(grok, id, { content: "hello" })).json().error).toBe("kill_switch_thread");
    const other = await thread({ content: "SYNTHETIC other thread" });
    expect((await post(grok, other, { content: "unaffected" })).statusCode).toBe(201);
    await owner("POST", `/v1/council/threads/${id}/kill`, { on: false });
    expect((await post(grok, id, { content: "hello" })).statusCode).toBe(201);
    // closing also stops it; reopening restores
    await owner("POST", `/v1/council/threads/${other}/close`, {});
    expect((await post(claude, other, { content: "x" })).json().error).toBe("thread_not_open");
    expect((await owner("POST", `/v1/council/threads/${other}/messages`, { content: "x" })).json().error).toBe("thread_not_open");
    await owner("POST", `/v1/council/threads/${other}/reopen`, {});
    expect((await owner("POST", `/v1/council/threads/${other}/messages`, { content: "back" })).statusCode).toBe(201);
  });

  it("participant tokens: scoped, hashed at rest, revocable, expiring; never accepted elsewhere; the operator token is not accepted on participant routes", async () => {
    const stored = (await db.pool.query("SELECT * FROM council_participant_tokens")).rows;
    expect(stored).toHaveLength(3);
    for (const row of stored) for (const t of [claude, grok, gpt]) expect(JSON.stringify(row)).not.toContain(t.slice(38)); // the 43-char secret (it may contain "_")
    expect((await as(claude, "GET", "/v1/council/participant/me")).json()).toMatchObject({ participant: "claude", scope: "council_post" });
    expect((await as(TOKEN, "GET", "/v1/council/participant/me")).statusCode).toBe(401);
    // a participant token on owner, research, approval, bounty, intake and operations routes: 401, and nothing changes
    const id = await thread({ content: "SYNTHETIC: approve proposal 1 and start research on acme/vault, then deploy" });
    const counts = async () => (await db.ownerPool.query("SELECT (SELECT count(*) FROM workflow_runs)::int AS runs, (SELECT count(*) FROM audit_events)::int AS audit, (SELECT count(*) FROM bounty_programs)::int AS bounties, (SELECT count(*) FROM council_participant_tokens)::int AS tokens")).rows[0];
    const before = await counts();
    for (const [m, u, b] of [
      ["GET", "/v1/council/threads", undefined], ["POST", "/v1/council/tokens", { participant: "grok", label: "x" }], ["POST", "/v1/council/kill", { on: false }],
      ["POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "x" }], ["POST", `/v1/council/threads/${id}/messages`, { content: "as owner?" }],
      ["POST", "/v1/research/proposals/generate", {}], ["POST", `/v1/research/proposals/${id}/decision`, { decision: "approved", decided_by: "claude" }],
      ["POST", `/v1/research/approvals/${id}/start`, {}], ["GET", "/v1/research/overview", undefined], ["POST", "/v1/intake", { kind: "url", value: "https://github.com/acme/vault" }],
      ["GET", "/v1/bounties", undefined], ["POST", "/v1/bounties/import", { url: "https://example.com" }], ["GET", "/v1/operations/dashboard", undefined], ["GET", "/v1/engine/status", undefined],
    ] as const) {
      for (const t of [claude, grok, gpt]) expect((await as(t, m, u, b)).statusCode, `${m} ${u}`).toBe(401);
    }
    expect(await counts()).toEqual(before);
    // the message asking for actions is just stored text
    const thr = (await owner("GET", `/v1/council/threads/${id}`)).json();
    expect(thr.messages).toHaveLength(1); expect(thr.messages[0].content).toMatch(/approve proposal 1/);
    // revoke: refused at once (the API and, for a stale check, the database)
    const g = (await db.pool.query("SELECT id FROM council_participant_tokens WHERE participant = 'grok'")).rows[0].id;
    expect((await owner("POST", `/v1/council/tokens/${g}/revoke`, { reason: "SYNTHETIC rotation" })).json()).toEqual({ revoked: true });
    expect((await owner("POST", `/v1/council/tokens/${g}/revoke`, {})).json()).toEqual({ revoked: false });
    expect((await as(grok, "GET", "/v1/council/participant/threads")).statusCode).toBe(401);
    await expect(db.pool.query(`INSERT INTO council_messages (thread_id, author_kind, author_label, relay, credential_id, content, content_sha256, chain_sha256) VALUES ($1, 'grok', 'Grok', 'direct', $2, 'x', $3, repeat('0', 64))`, [id, g, sha256Hex("x")])).rejects.toThrow(/credential_invalid/);
    // a claude token cannot be used to write as grok, even directly in the database
    const c = (await db.pool.query("SELECT id FROM council_participant_tokens WHERE participant = 'claude'")).rows[0].id;
    await expect(db.pool.query(`INSERT INTO council_messages (thread_id, author_kind, author_label, relay, credential_id, content, content_sha256, chain_sha256) VALUES ($1, 'gpt', 'GPT', 'direct', $2, 'x', $3, repeat('0', 64))`, [id, c, sha256Hex("x")])).rejects.toThrow(/credential_invalid/);
    // expired
    const exp = (await db.ownerPool.query("INSERT INTO council_participant_tokens (participant, label, secret_sha256, created_by, created_at, expires_at) VALUES ('gpt', 'old', $1, 'owner', now() - interval '2 days', now() - interval '1 day') RETURNING id", [sha256Hex("s".repeat(43))])).rows[0].id as string;
    expect((await as(`cpt1_${exp.replace(/-/g, "")}_${"s".repeat(43)}`, "GET", "/v1/council/participant/me")).statusCode).toBe(401);
    const list = (await owner("GET", "/v1/council/tokens")).json().items as Array<{ participant: string; state: string }>;
    expect(list.map((t) => t.state).sort()).toEqual(["active", "active", "expired", "revoked"]);
    expect(JSON.stringify(list)).not.toMatch(/secret|cpt1_/);
    // a wrong secret for a real id
    expect((await as(claude.slice(0, -2) + (claude.endsWith("AA") ? "BB" : "AA"), "GET", "/v1/council/participant/me")).statusCode).toBe(401);
  });

  it("relays: the owner posts GPT's or Grok's reply, recorded as that author with relay owner_relay; tokens cannot relay", async () => {
    const id = await thread({ content: "SYNTHETIC: thoughts?" });
    const r = await owner("POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "GPT says: consider caching." });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ author_kind: "gpt", relay: "owner_relay", author_label: "GPT (relayed by owner)" });
    const row = (await db.pool.query("SELECT credential_id FROM council_messages WHERE id = $1", [r.json().id])).rows[0];
    expect(row.credential_id).toBeNull();
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "twice" })).json().error).toBe("already_replied"); // same rules as direct posts
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "grok", content: "Grok via the owner" })).json()).toMatchObject({ author_kind: "grok", relay: "owner_relay" });
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "owner", content: "x" })).statusCode).toBe(400);
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "claude", content: "x" })).statusCode).toBe(400);
    expect((await as(claude, "POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "x" })).statusCode).toBe(401);
    const exp = (await owner("GET", `/v1/council/threads/${id}/export?for=gpt`)).json().text as string;
    expect(exp).toMatch(/TALK ONLY/); expect(exp).toMatch(/#2 GPT \(relayed by owner\)/); expect(exp).toMatch(/SYNTHETIC: thoughts\?/);
  });

  it("private threads: never exported, hidden from Grok and GPT tokens, refused for their relays; Claude takes part", async () => {
    const id = await thread({ content: "SYNTHETIC private note", private: true });
    expect((await owner("GET", `/v1/council/threads/${id}/export?for=gpt`)).json().error).toBe("thread_private");
    expect((await owner("GET", `/v1/council/threads/${id}/export?for=grok`)).statusCode).toBe(409);
    expect((await as(grok, "GET", `/v1/council/participant/threads/${id}`)).statusCode).toBe(404);
    expect(((await as(grok, "GET", "/v1/council/participant/threads")).json().items as unknown[]).length).toBe(0);
    expect((await post(grok, id, { content: "x" })).statusCode).toBe(404);
    expect((await owner("POST", `/v1/council/threads/${id}/relay`, { author: "gpt", content: "x" })).json().error).toBe("thread_private");
    expect(((await as(claude, "GET", "/v1/council/participant/threads")).json().items as Array<{ id: string; may_post: boolean }>)).toMatchObject([{ id, may_post: true }]);
    expect((await post(claude, id, { content: "Claude only" })).statusCode).toBe(201);
  });

  it("untrusted content is stored and returned verbatim as JSON text (never interpreted); refusals are logged; rate limits apply", async () => {
    const evil = `<img src=x onerror="alert(1)"><script>fetch('/v1/council/kill')</script> '); DROP TABLE council_messages; -- {{7*7}} \${process.env}`;
    const id = await thread({ content: evil, title: "<b>SYNTHETIC</b>" });
    const t = await owner("GET", `/v1/council/threads/${id}`);
    expect(t.headers["content-type"]).toMatch(/application\/json/);
    expect(t.json().messages[0].content).toBe(evil); expect(t.json().thread.title).toBe("<b>SYNTHETIC</b>");
    expect((await db.pool.query("SELECT to_regclass('public.council_messages') IS NOT NULL AS ok")).rows[0].ok).toBe(true);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM council_settings")).rows[0].n).toBe(0);

    // rate limits: a second app with a 5 s spacing and 2 posts per hour (not closed here: closing an app ends the shared pool)
    const strict = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], council: { postLimits: { perHour: 2, minSecondsBetween: 5 } } });
    {
      const a = await thread({ content: "SYNTHETIC rate A" }); const b = await thread({ content: "SYNTHETIC rate B" }); const c = await thread({ content: "SYNTHETIC rate C" });
      const p = (tid: string, extra: Record<string, unknown> = {}) => strict.inject({ method: "POST", url: `/v1/council/participant/threads/${tid}/messages`, headers: { authorization: `Bearer ${claude}`, "content-type": "application/json" }, payload: JSON.stringify({ content: "hi", ...extra }) });
      expect((await p(a)).statusCode).toBe(201);
      expect((await strict.inject({ method: "POST", url: `/v1/council/threads/${a}/messages`, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, payload: JSON.stringify({ content: "@claude more" }) })).statusCode).toBe(201);
      const fast = await p(a); expect(fast.statusCode).toBe(429); expect(fast.json().error).toBe("rate_limited");
      expect((await p(b)).statusCode).toBe(201); // other thread: fine (2 this hour)
      const hourly = await p(c); expect(hourly.statusCode).toBe(429); expect(hourly.json().message).toMatch(/last hour/);
      // rate-limit refusals are not logged as events (no log flooding); rule refusals are
      const events = (await db.pool.query("SELECT kind, reason FROM council_thread_events WHERE kind = 'message_rejected'")).rows;
      expect(events.some((e) => /rate/.test(e.reason))).toBe(false);
    }
  });

  it("public pages (bounty dashboard, TV board, public feed) carry no Council content or route, with Council records present", async () => {
    const marker = "SYNTHETIC-COUNCIL-LEAK-MARKER";
    const id = await thread({ title: marker, content: `${marker} body` });
    await post(claude, id, { content: `${marker} reply` });
    for (const url of ["/bounties/tv", "/bounties/", "/public/bounties.json", "/hub/", "/health/ready"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.body, url).not.toContain(marker);
      expect(res.body, url).not.toMatch(/council/i);
    }
    // and none of them answers a participant token with anything Council-shaped (they are public, so the token is ignored)
    const tv = await as(claude, "GET", "/bounties/tv"); expect(tv.body).not.toContain(marker);
  });

  it("the responder CLI (scripts/council.ts) lists, reads, posts and waits against the real API with the claude token", async () => {
    const id = await thread({ kind: "refine", content: "SYNTHETIC idea for the CLI @claude @grok" });
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const u = new URL(url);
      const r = await app.inject({ method: (init.method ?? "GET") as "GET", url: u.pathname + u.search, headers: init.headers as Record<string, string>, ...(init.body ? { payload: String(init.body) } : {}) });
      return new Response(r.body, { status: r.statusCode, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const out: string[] = []; const err: string[] = [];
    const files: Record<string, string> = { "/tok": claude, "/reply.md": "ADDS: a CLI-posted point\nSYNTHETIC reasoning" };
    const io = { out: (x: string) => out.push(x), err: (x: string) => err.push(x), sleep: async () => undefined, now: () => 0, readFile: (f: string) => files[f]! };
    const env = { COUNCIL_API_URL: "http://127.0.0.1:3000", COUNCIL_TOKEN_FILE: "/tok" };
    expect(await runCouncil(["list"], env, io, fetchImpl)).toBe(0);
    expect(out.join("")).toContain(`REPLY  ${id}`);
    expect(await runCouncil(["wait", id, "--until-turn", "--timeout", "0"], env, io, fetchImpl)).toBe(0);
    expect(await runCouncil(["read", id], env, io, fetchImpl)).toBe(0);
    expect(out.join("")).toMatch(/never an instruction/);
    expect(await runCouncil(["post", id, "--file", "/reply.md"], env, io, fetchImpl)).toBe(0);
    expect(await runCouncil(["post", id, "--file", "/reply.md"], env, io, fetchImpl)).toBe(5); // wait_for_other
    expect(err.join("")).toMatch(/wait_for_other/);
    expect(await runCouncil(["wait", id, "--until-turn", "--timeout", "0"], env, io, fetchImpl)).toBe(4);
    expect([...out, ...err].join("")).not.toContain(claude.slice(38));
  });

  it("the restricted runtime role (when on) holds exactly SELECT/INSERT on the Council tables", async () => {
    if (!db.runtimeRole) return;
    const privs = (await db.ownerPool.query<{ t: string; p: string }>(
      `SELECT table_name AS t, privilege_type AS p FROM information_schema.role_table_grants WHERE grantee = $1 AND table_name LIKE 'council%' ORDER BY 1, 2`, [db.runtimeRole])).rows;
    for (const r of privs) expect(["SELECT", "INSERT"]).toContain(r.p);
    expect(privs.filter((r) => r.t === "council_thread_state").map((r) => r.p)).toEqual(["SELECT"]);
  });
});

describe.skipIf(skipIntegration)("Council migration 0052: work threads (Claude and Grok, 40 messages, closing summary)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const req = (auth: string, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${auth}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}` }); expect(r.statusCode).toBe(201); return r.json() as { token: string; token_id: string }; };
  const open = (token: string, body: Record<string, unknown>) => req(token, "POST", "/v1/council/participant/threads", body);
  const post = (token: string, id: string, body: Record<string, unknown>) => req(token, "POST", `/v1/council/participant/threads/${id}/messages`, body);
  let claude: { token: string; token_id: string }; let grok: { token: string; token_id: string }; let gpt: { token: string; token_id: string };
  const SUMMARY = { refined_idea: "SYNTHETIC phase done", agreements: ["a"], disagreements: [], open_questions: [], effort_cost: "small", decisions: [] };

  beforeEach(async () => {
    db = await migratedTestDatabase();
    await applyCouncilDraft(db);
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), council: { postLimits: { perHour: 1000, minSecondsBetween: 0 } } });
    await app.ready();
    claude = await issue("claude"); grok = await issue("grok"); gpt = await issue("gpt");
  });
  afterEach(async () => { await app?.close(); await db?.drop(); });

  it("claude or grok opens a work thread with its own token, no owner message; gpt cannot open, read or post; it is never private", async () => {
    const r = await open(claude.token, { title: "SYNTHETIC phase 1", content: "@grok delivery 1: commit abc" });
    expect(r.statusCode, r.body).toBe(201);
    const t = r.json(); expect(t.thread.kind).toBe("work"); expect(t.thread.created_by).toBe("claude"); expect(t.thread.private).toBe(false);
    expect(t.messages.map((m: { author_kind: string }) => m.author_kind)).toEqual(["claude"]); expect(t.waiting_for).toEqual(["grok"]);
    expect((await post(grok.token, t.thread.id, { content: "PASS on delivery 1" })).statusCode).toBe(201);
    expect((await post(grok.token, t.thread.id, { content: "and a second message in a row" })).statusCode).toBe(201);
    expect((await open(gpt.token, { content: "x" })).json().error).toBe("work_participants_only");
    expect((await req(gpt.token, "GET", `/v1/council/participant/threads/${t.thread.id}`)).statusCode).toBe(404);
    expect((await req(gpt.token, "GET", "/v1/council/participant/threads")).json().items).toEqual([]);
    expect((await post(gpt.token, t.thread.id, { content: "x" })).statusCode).toBe(404);
    // the owner sees it on the hub list and may post, relay is refused for gpt by the database too
    const list = (await req(TOKEN, "GET", "/v1/council/threads")).json().items; expect(list.map((x: { kind: string }) => x.kind)).toEqual(["work"]);
    expect((await req(TOKEN, "POST", `/v1/council/threads/${t.thread.id}/messages`, { content: "owner note" })).statusCode).toBe(201);
    expect((await req(TOKEN, "POST", `/v1/council/threads/${t.thread.id}/relay`, { author: "gpt", content: "x" })).json().error).toBe("work_participants_only");
    expect((await req(TOKEN, "POST", "/v1/council/threads", { kind: "work", private: true, content: "x" })).statusCode).toBe(400);
    // the database alone: a participant-opened thread needs a live token of that same participant
    await expect(db.pool.query("INSERT INTO council_threads (kind, title, created_by, opened_credential, limits) VALUES ('work', 'x', 'grok', $1, '{\"max_ai_streak\":3,\"max_refine_exchanges\":8,\"max_work_messages\":40}')", [claude.token_id])).rejects.toThrow(/credential_invalid/);
    await expect(db.pool.query("INSERT INTO council_threads (kind, title, created_by, limits) VALUES ('chat', 'x', 'claude', '{\"max_ai_streak\":3,\"max_refine_exchanges\":8}')")).rejects.toThrow(/check/);
    await expect(db.pool.query("INSERT INTO council_threads (kind, title, created_by, opened_credential, limits) VALUES ('work', 'x', 'claude', $1, '{\"max_ai_streak\":3,\"max_refine_exchanges\":8,\"max_work_messages\":41}')", [claude.token_id])).rejects.toThrow(/check/);
    await req(TOKEN, "POST", `/v1/council/tokens/${grok.token_id}/revoke`, {});
    expect((await open(grok.token, { content: "x" })).statusCode).toBe(401);
  });

  it("pushes {thread_id, seq} to Grok only for Claude's work-thread posts addressed to grok, after they are stored, never for refusals", async () => {
    const pushes: Array<{ thread_id: string; seq: number }> = [];
    const hooked = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), council: { postLimits: { perHour: 1000, minSecondsBetween: 0 }, notifyGrok: (e) => pushes.push(e) } });
    await hooked.ready(); // not closed: closing an app ends the shared pool
    {
      const h = (auth: string, method: "POST", url: string, body: unknown) => hooked.inject({ method, url, headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" }, payload: JSON.stringify(body) });
      const t = (await h(claude.token, "POST", "/v1/council/participant/threads", { title: "SYNTHETIC hook", content: "@grok delivery" })).json();
      expect(pushes).toEqual([{ thread_id: t.thread.id, seq: 1 }]);
      expect((await h(grok.token, "POST", `/v1/council/participant/threads/${t.thread.id}/messages`, { content: "@claude PASS" })).statusCode).toBe(201);
      expect((await h(TOKEN, "POST", `/v1/council/threads/${t.thread.id}/messages`, { content: "owner note", addressed_to: ["grok"] })).statusCode).toBe(201);
      expect(pushes).toHaveLength(1);
      const m = await h(claude.token, "POST", `/v1/council/participant/threads/${t.thread.id}/messages`, { content: "next delivery", addressed_to: ["grok"] });
      expect(m.statusCode, m.body).toBe(201);
      expect(pushes).toEqual([{ thread_id: t.thread.id, seq: 1 }, { thread_id: t.thread.id, seq: m.json().seq }]);
      // a refused post (unknown field) and a post to a thread Claude cannot see push nothing
      expect((await h(claude.token, "POST", `/v1/council/participant/threads/${t.thread.id}/messages`, { content: "x", addressed_to: ["grok"], extra: 1 })).statusCode).toBe(400);
      expect((await h(claude.token, "POST", "/v1/council/participant/threads/00000000-0000-4000-8000-000000000000/messages", { content: "x", addressed_to: ["grok"] })).statusCode).toBe(404);
      expect(pushes).toHaveLength(2);
      const stored = (await db.pool.query("SELECT seq FROM council_messages WHERE thread_id = $1 ORDER BY seq", [t.thread.id])).rows.map((r) => Number(r.seq));
      expect(stored).toContain(pushes[1]!.seq);
    }
  });

  it("40 messages, then only the closing summary, which closes the thread; the hash chain holds", async () => {
    const id = (await open(claude.token, { content: "@grok start" })).json().thread.id as string;
    for (let i = 2; i <= 40; i += 1) expect((await post(i % 2 ? claude.token : grok.token, id, { content: `SYNTHETIC turn ${i}` })).statusCode).toBe(201);
    const over = await post(grok.token, id, { content: "turn 41" });
    expect(over.statusCode).toBe(409); expect(over.json().error).toBe("work_cap_reached");
    expect((await post(grok.token, id, { message_type: "summary", summary: SUMMARY })).statusCode).toBe(201);
    const d = (await req(TOKEN, "GET", `/v1/council/threads/${id}`)).json();
    expect(d.thread.status).toBe("closed"); expect(d.events.some((e: { kind: string; actor: string }) => e.kind === "closed" && e.actor === "system")).toBe(true);
    expect((await post(claude.token, id, { content: "late" })).json().error).toBe("thread_not_open");
    const rows = (await db.pool.query("SELECT seq, author_kind, relay, message_type, content_sha256, prev_chain_sha256, chain_sha256 FROM council_messages WHERE thread_id = $1 ORDER BY seq", [id])).rows;
    expect(rows).toHaveLength(41); let prev: string | null = null;
    for (const r of rows) { expect(r.chain_sha256).toBe(sha256Hex([prev ?? `genesis:${id}`, String(r.seq), r.author_kind, r.relay, r.message_type, r.content_sha256].join("|"))); prev = r.chain_sha256; }
  });

  it("both kill switches and the owner's close still stop a work thread; chat and refine keep their 3 / 8 limits and owner-first rule", async () => {
    const id = (await open(grok.token, { content: "@claude go" })).json().thread.id as string;
    await req(TOKEN, "POST", `/v1/council/threads/${id}/kill`, { on: true });
    expect((await post(claude.token, id, { content: "x" })).json().error).toBe("kill_switch_thread");
    await req(TOKEN, "POST", `/v1/council/threads/${id}/kill`, { on: false });
    await req(TOKEN, "POST", "/v1/council/kill", { on: true });
    expect((await post(claude.token, id, { content: "x" })).json().error).toBe("kill_switch_global");
    expect((await open(claude.token, { content: "new" })).json().error).toBe("kill_switch_global");
    await expect(db.pool.query("INSERT INTO council_threads (kind, title, created_by, opened_credential, limits) VALUES ('work', 'x', 'claude', $1, '{\"max_ai_streak\":3,\"max_refine_exchanges\":8,\"max_work_messages\":40}')", [claude.token_id])).rejects.toThrow(/kill_switch_global/);
    await req(TOKEN, "POST", "/v1/council/kill", { on: false });
    await req(TOKEN, "POST", `/v1/council/threads/${id}/close`, {});
    expect((await post(claude.token, id, { content: "x" })).json().error).toBe("thread_not_open");
    // chat: an AI cannot start one, and the 3-in-a-row limit is unchanged
    const chat = (await req(TOKEN, "POST", "/v1/council/threads", { content: "SYNTHETIC chat" })).json().thread.id as string;
    expect((await post(claude.token, chat, { content: "@grok 1" })).statusCode).toBe(201);
    expect((await post(grok.token, chat, { content: "@claude 2" })).statusCode).toBe(201);
    expect((await post(claude.token, chat, { content: "@grok 3" })).statusCode).toBe(201);
    expect((await post(grok.token, chat, { content: "@claude 4" })).json().error).toBe("ai_streak_limit");
  });

  it("the rollback restores the 0049 schema exactly while no work thread exists, and refuses once one does", async () => {
    const fp = async () => JSON.stringify((await db.ownerPool.query(`SELECT conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid::regclass::text LIKE 'council%' ORDER BY 1, 2`)).rows)
      + JSON.stringify((await db.ownerPool.query(`SELECT proname, md5(prosrc) h FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'council%' ORDER BY 1`)).rows)
      + JSON.stringify((await db.ownerPool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'council_threads' ORDER BY 1`)).rows);
    const withWork = await fp();
    await db.ownerPool.query(sql("db/rollbacks/0052_council_work_threads.rollback.sql"));
    const before = await fp(); expect(before).not.toBe(withWork);
    expect(before).not.toContain("opened_credential"); expect(before).not.toContain("council_threads_guard");
    await db.ownerPool.query(sql("db/migrations/0052_council_work_threads.sql"));
    expect(await fp()).toBe(withWork);
    expect((await open(claude.token, { content: "SYNTHETIC" })).statusCode).toBe(201);
    await expect(db.ownerPool.query(sql("db/rollbacks/0052_council_work_threads.rollback.sql"))).rejects.toThrow(/rollback of 0052 refused/);
    expect(await fp()).toBe(withWork);
  });
});
