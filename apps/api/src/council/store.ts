import type { Pool, PoolClient } from "pg";
import {
  DEFAULT_LIMITS, evaluatePost, exchangesInRound, extractAdds, addsKey, isParticipant, LABEL, MAX_AI_POSTS_PER_HOUR, MAX_CONTENT_BYTES, MAX_CONTENT_CHARS, MAX_TITLE_CHARS,
  MAX_WORK_MESSAGES, MIN_SECONDS_BETWEEN_POSTS, WORK_PARTICIPANTS, parseMentions, parseSummaryMarkdown, checkSummary, renderSummary, sha256Hex, SummaryError, waitingFor,
  type CouncilMessage, type MessageType, type Participant, type Summary, type ThreadFacts, type ThreadKind,
} from "./rules.js";

/**
 * Council storage (draft 0049). Every write is an INSERT; the database refuses UPDATE/DELETE/TRUNCATE. AI posts are checked here
 * (evaluatePost, rate limits) under the thread's advisory lock, then again by the database guard. Nothing outside apps/api/src/council
 * reads these tables (see council-isolation.test.ts): the chat is talk only, it is not research input.
 */
export class CouncilError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) { super(message); this.name = "CouncilError"; }
}
type Q = Pick<Pool, "query">;

export async function councilInstalled(db: Q): Promise<boolean> {
  return (await db.query<{ ok: boolean }>("SELECT to_regclass('public.council_messages') IS NOT NULL AS ok")).rows[0]!.ok;
}
async function need(db: Q) { if (!(await councilInstalled(db))) throw new CouncilError("council_not_installed", "this database has no Council tables (draft migration 0049 is not applied)", 503); }

/** The database guard's refusals ("council refused (code): ...") become the same CouncilError as the code's own. */
function dbRefusal(error: unknown): never {
  const e = error as { code?: string; message?: string };
  if (e?.code === "23514" && /council refused \((\w+)\)/.test(String(e.message))) {
    const code = /council refused \((\w+)\)/.exec(String(e.message))![1]!;
    throw new CouncilError(code, String(e.message).replace(/^.*?council refused \(\w+\):?\s*/, "") || code);
  }
  if (e?.code === "23514" || e?.code === "22001") throw new CouncilError("invalid_message", "the message breaks a database limit (size or shape)", 400);
  throw error;
}

async function inTx<T>(pool: Pool, threadId: string | null, f: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (threadId) await c.query("SELECT pg_advisory_xact_lock(hashtextextended('council:' || $1::text, 0))", [threadId]);
    const r = await f(c);
    await c.query("COMMIT");
    return r;
  } catch (error) { await c.query("ROLLBACK").catch(() => undefined); throw error; } finally { c.release(); }
}

export type ThreadRow = { id: string; kind: ThreadKind; created_by: "owner" | Participant; title: string; private: boolean; limits: { max_ai_streak: number; max_refine_exchanges: number; max_work_messages?: number }; created_at: string; status: "open" | "closed" | "stopped"; killed: boolean; last_message_at: string | null; message_count: number };
export type MessageRow = {
  id: string; seq: number; author_kind: "owner" | Participant; author_label: string; relay: "direct" | "owner_relay"; addressed_to: Participant[]; message_type: MessageType;
  summary: Summary | null; adds: string | null; adds_key: string | null; content: string; content_sha256: string; chain_sha256: string; prev_chain_sha256: string | null; created_at: string;
};
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v));
const threadOf = (r: Record<string, unknown>): ThreadRow => ({ id: String(r.id), kind: r.kind as ThreadRow["kind"], created_by: (r.created_by ?? "owner") as ThreadRow["created_by"], title: String(r.title), private: Boolean(r.private), limits: r.limits as ThreadRow["limits"],
  created_at: iso(r.created_at)!, status: r.status as ThreadRow["status"], killed: Boolean(r.killed), last_message_at: iso(r.last_message_at), message_count: Number(r.message_count) });
const messageOf = (r: Record<string, unknown>): MessageRow => ({ ...(r as unknown as MessageRow), created_at: iso(r.created_at)!, seq: Number(r.seq), addressed_to: (r.addressed_to as Participant[]) ?? [] });

const THREAD_SELECT = `SELECT t.id, t.kind, t.created_by, t.title, t.private, t.limits, t.created_at, s.status, s.killed, s.last_message_at, s.message_count
  FROM council_threads t JOIN council_thread_state s ON s.thread_id = t.id`;
const MESSAGE_COLUMNS = "id, thread_id, seq, author_kind, author_label, relay, addressed_to, message_type, summary, adds, adds_key, content, content_sha256, chain_sha256, prev_chain_sha256, created_at";

export async function globalKill(db: Q): Promise<{ on: boolean; set_at: string | null; reason: string | null }> {
  const r = (await db.query("SELECT global_kill, created_at, reason FROM council_settings ORDER BY id DESC LIMIT 1")).rows[0];
  return { on: Boolean(r?.global_kill), set_at: iso(r?.created_at), reason: (r?.reason as string | null) ?? null };
}

const factsOf = (t: ThreadRow, global: boolean): ThreadFacts => ({ kind: t.kind, status: t.status, killed: t.killed, global_kill: global, private: t.private, limits: t.limits });
const asRule = (m: MessageRow): CouncilMessage => ({ seq: m.seq, author_kind: m.author_kind, addressed_to: m.addressed_to, message_type: m.message_type, adds_key: m.adds_key });

export type ThreadDetail = { thread: ThreadRow; messages: MessageRow[]; waiting_for: Array<Participant | "owner">; exchanges: number; global_kill: boolean; chain_head: string | null };

async function readThread(db: Q, id: string): Promise<{ thread: ThreadRow; messages: MessageRow[] } | null> {
  const t = (await db.query(`${THREAD_SELECT} WHERE t.id = $1`, [id])).rows[0];
  if (!t) return null;
  const messages = (await db.query(`SELECT ${MESSAGE_COLUMNS} FROM council_messages WHERE thread_id = $1 ORDER BY seq`, [id])).rows.map(messageOf);
  return { thread: threadOf(t), messages };
}

/** What a participant's token may read: private threads are Claude's only; work threads are Claude's and Grok's only. */
export const visibleTo = (t: Pick<ThreadRow, "private" | "kind">, viewer: Participant): boolean =>
  (!t.private || viewer === "claude") && (t.kind !== "work" || (WORK_PARTICIPANTS as readonly string[]).includes(viewer));

/** `viewer`: the participant reading through its token (private threads are hidden from grok and gpt). */
export async function getThread(db: Q, id: string, viewer?: Participant): Promise<ThreadDetail | null> {
  await need(db);
  const r = await readThread(db, id);
  if (!r || (viewer && !visibleTo(r.thread, viewer))) return null;
  const g = (await globalKill(db)).on;
  return { ...r, waiting_for: waitingFor(factsOf(r.thread, g), r.messages.map(asRule)), exchanges: r.thread.kind === "refine" ? exchangesInRound(r.messages.map(asRule)) : 0, global_kill: g, chain_head: r.messages.at(-1)?.chain_sha256 ?? null };
}

export async function listThreads(db: Q, opts: { viewer?: Participant; status?: "open" | "closed" | "stopped"; limit?: number } = {}): Promise<{ installed: boolean; global_kill: boolean; items: Array<ThreadRow & { waiting_for: Array<Participant | "owner">; exchanges: number; last_author: string | null }> }> {
  if (!(await councilInstalled(db))) return { installed: false, global_kill: false, items: [] };
  const rows = (await db.query(`${THREAD_SELECT} ${opts.viewer && opts.viewer !== "claude" ? "WHERE NOT t.private" : ""} ORDER BY COALESCE(s.last_message_at, t.created_at) DESC LIMIT $1`, [opts.limit ?? 200])).rows.map(threadOf)
    .filter((t) => (!opts.status || t.status === opts.status) && (!opts.viewer || visibleTo(t, opts.viewer)));
  const g = (await globalKill(db)).on;
  const ids = rows.map((t) => t.id);
  const msgs = ids.length ? (await db.query(`SELECT ${MESSAGE_COLUMNS} FROM council_messages WHERE thread_id = ANY($1::uuid[]) ORDER BY thread_id, seq`, [ids])).rows : [];
  const by = new Map<string, MessageRow[]>();
  for (const m of msgs) { const k = String(m.thread_id); if (!by.has(k)) by.set(k, []); by.get(k)!.push(messageOf(m)); }
  return { installed: true, global_kill: g, items: rows.map((t) => {
    const ms = (by.get(t.id) ?? []).map(asRule);
    return { ...t, waiting_for: waitingFor(factsOf(t, g), ms), exchanges: t.kind === "refine" ? exchangesInRound(ms) : 0, last_author: ms.at(-1)?.author_kind ?? null };
  }) };
}

function checkContent(content: unknown): string {
  if (typeof content !== "string") throw new CouncilError("invalid_message", "content must be text", 400);
  const c = content.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
  if (!c) throw new CouncilError("invalid_message", "the message is empty", 400);
  if (c.length > MAX_CONTENT_CHARS || Buffer.byteLength(c, "utf8") > MAX_CONTENT_BYTES) throw new CouncilError("message_too_large", `a message is at most ${MAX_CONTENT_CHARS} characters`, 413);
  return c;
}
function checkAddressed(raw: unknown, content: string, self?: Participant): Participant[] {
  const list = raw === undefined || raw === null ? parseMentions(content) : raw;
  if (!Array.isArray(list) || !list.every(isParticipant)) throw new CouncilError("invalid_message", "addressed_to lists claude, grok or gpt", 400);
  return [...new Set(list as Participant[])].filter((p) => p !== self);
}

async function insertMessage(c: Q, m: { threadId: string; author: "owner" | Participant; label: string; relay: "direct" | "owner_relay"; credentialId: string | null; addressed: Participant[]; type: MessageType; summary: Summary | null; adds: string | null; content: string }): Promise<MessageRow> {
  try {
    return messageOf((await c.query(
      `INSERT INTO council_messages (thread_id, author_kind, author_label, relay, credential_id, addressed_to, message_type, summary, adds, content, content_sha256, chain_sha256)
       VALUES ($1, $2, $3, $4, $5, $6::text[], $7, $8::jsonb, $9, $10, $11, repeat('0', 64)) RETURNING ${MESSAGE_COLUMNS}`,
      [m.threadId, m.author, m.label, m.relay, m.credentialId, m.addressed, m.type, m.summary ? JSON.stringify(m.summary) : null, m.adds, m.content, sha256Hex(m.content)])).rows[0]);
  } catch (error) { return dbRefusal(error); }
}

export async function createThread(pool: Pool, raw: { kind?: unknown; title?: unknown; content?: unknown; addressed_to?: unknown; private?: unknown; max_refine_exchanges?: unknown }): Promise<ThreadDetail> {
  await need(pool);
  const kind = raw.kind ?? "chat";
  if (kind !== "chat" && kind !== "refine" && kind !== "work") throw new CouncilError("invalid_thread", "kind is chat, refine or work", 400);
  if (kind === "work" && raw.private === true) throw new CouncilError("invalid_thread", "a work thread is never private", 400);
  const content = checkContent(raw.content);
  const title = (typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : content.split("\n")[0]!).slice(0, MAX_TITLE_CHARS);
  const addressed = checkAddressed(raw.addressed_to, content);
  const exchanges = raw.max_refine_exchanges === undefined ? DEFAULT_LIMITS.max_refine_exchanges : Number(raw.max_refine_exchanges);
  if (!Number.isInteger(exchanges) || exchanges < 1 || exchanges > DEFAULT_LIMITS.max_refine_exchanges) throw new CouncilError("invalid_thread", `max_refine_exchanges is 1-${DEFAULT_LIMITS.max_refine_exchanges}`, 400);
  if (raw.private !== undefined && typeof raw.private !== "boolean") throw new CouncilError("invalid_thread", "private is true or false", 400);
  const id = await inTx(pool, null, async (c) => {
    const t = (await c.query<{ id: string }>("INSERT INTO council_threads (kind, title, private, limits) VALUES ($1, $2, $3, $4::jsonb) RETURNING id",
      [kind, title, raw.private === true, JSON.stringify(limitsFor(kind, exchanges))])).rows[0]!.id;
    await insertMessage(c, { threadId: t, author: "owner", label: "owner", relay: "direct", credentialId: null, addressed, type: "message", summary: null, adds: null, content });
    return t;
  });
  return (await getThread(pool, id))!;
}

const limitsFor = (kind: ThreadKind, exchanges: number = DEFAULT_LIMITS.max_refine_exchanges) =>
  ({ max_ai_streak: DEFAULT_LIMITS.max_ai_streak, max_refine_exchanges: exchanges, ...(kind === "work" ? { max_work_messages: MAX_WORK_MESSAGES } : {}) });

/**
 * A participant (claude or grok, through its own token) opens a WORK thread (0052) with its first message. No owner message is
 * needed; the database checks again that the token is a live token of that participant and that the global kill switch is off.
 */
export async function openWorkThread(pool: Pool, opener: { participant: Participant; tokenId: string }, raw: { title?: unknown; content?: unknown; addressed_to?: unknown }): Promise<ThreadDetail> {
  await need(pool);
  if (!(WORK_PARTICIPANTS as readonly string[]).includes(opener.participant)) throw new CouncilError("work_participants_only", "only Claude and Grok open work threads", 403);
  const content = checkContent(raw.content);
  const title = (typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : content.split("\n")[0]!).slice(0, MAX_TITLE_CHARS);
  const addressed = checkAddressed(raw.addressed_to, content, opener.participant);
  if (addressed.some((p) => !(WORK_PARTICIPANTS as readonly string[]).includes(p))) throw new CouncilError("work_participants_only", "a work thread addresses claude or grok only", 400);
  if ((await globalKill(pool)).on) throw new CouncilError("kill_switch_global", "the global kill switch is on");
  let id: string;
  try {
    id = await inTx(pool, null, async (c) => {
      const t = (await c.query<{ id: string }>("INSERT INTO council_threads (kind, title, created_by, opened_credential, limits) VALUES ('work', $1, $2, $3, $4::jsonb) RETURNING id",
        [title, opener.participant, opener.tokenId, JSON.stringify(limitsFor("work"))])).rows[0]!.id;
      await insertMessage(c, { threadId: t, author: opener.participant, label: LABEL[opener.participant], relay: "direct", credentialId: opener.tokenId, addressed, type: "message", summary: null, adds: null, content });
      return t;
    });
  } catch (error) { return dbRefusal(error); }
  return (await getThread(pool, id))!;
}

async function threadForWrite(c: Q, id: string): Promise<{ thread: ThreadRow; messages: MessageRow[] }> {
  const r = await readThread(c, id);
  if (!r) throw new CouncilError("thread_not_found", "no such thread", 404);
  return r;
}

/** The owner writes. In a STOPPED refine thread this reopens it and starts a new round; a CLOSED thread must be reopened first. */
export async function postOwnerMessage(pool: Pool, threadId: string, raw: { content?: unknown; addressed_to?: unknown }): Promise<MessageRow> {
  await need(pool);
  const content = checkContent(raw.content);
  const addressed = checkAddressed(raw.addressed_to, content);
  return inTx(pool, threadId, async (c) => {
    const { thread } = await threadForWrite(c, threadId);
    if (thread.status === "closed") throw new CouncilError("thread_not_open", "the thread is closed; reopen it first");
    if (thread.status === "stopped") await c.query("INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES ($1, 'reopened', 'owner', 'the owner wrote after the summary')", [threadId]);
    return insertMessage(c, { threadId, author: "owner", label: "owner", relay: "direct", credentialId: null, addressed, type: "message", summary: null, adds: null, content });
  });
}

export type AiPost = { author: Participant; channel: { kind: "token"; tokenId: string } | { kind: "owner_relay" }; content?: unknown; message_type?: unknown; summary?: unknown; addressed_to?: unknown; adds?: unknown };

/**
 * An AI participant's message: through its own token (relay 'direct') or pasted by the owner (relay 'owner_relay', recorded as such).
 * Refused posts are logged as `message_rejected` events (except rate-limit refusals, so a flood cannot flood the log).
 */
export type PostLimits = { perHour: number; minSecondsBetween: number };
export const DEFAULT_POST_LIMITS: PostLimits = { perHour: MAX_AI_POSTS_PER_HOUR, minSecondsBetween: MIN_SECONDS_BETWEEN_POSTS };

export async function postAiMessage(pool: Pool, threadId: string, p: AiPost, limits: PostLimits = DEFAULT_POST_LIMITS): Promise<MessageRow> {
  await need(pool);
  const type = p.message_type ?? "message";
  if (type !== "message" && type !== "summary") throw new CouncilError("invalid_message", "message_type is message or summary", 400);
  let content: string; let summary: Summary | null = null;
  try {
    if (type === "summary") { summary = p.summary !== undefined ? checkSummary(p.summary) : parseSummaryMarkdown(checkContent(p.content)); content = checkContent(renderSummary(summary)); }
    else content = checkContent(p.content);
  } catch (error) {
    if (error instanceof SummaryError) throw new CouncilError(error.code, error.message, 400);
    throw error;
  }
  if (p.adds !== undefined && p.adds !== null && typeof p.adds !== "string") throw new CouncilError("invalid_message", "adds is text", 400);
  const addressed = checkAddressed(p.addressed_to, content, p.author);
  try {
    return await inTx(pool, threadId, async (c) => {
      const { thread, messages } = await threadForWrite(c, threadId);
      const adds = type === "message" && thread.kind === "refine" ? extractAdds(content, p.adds as string | undefined) : null;
      const verdict = evaluatePost(factsOf(thread, (await globalKill(c)).on), messages.map(asRule), { author: p.author, message_type: type, adds_key: adds ? addsKey(adds) : null });
      if (!verdict.ok) throw new CouncilError(verdict.code, verdict.reason);
      const recent = (await c.query<{ hour: number; here: number }>(
        `SELECT count(*)::int AS hour, count(*) FILTER (WHERE thread_id = $2 AND created_at > now() - ($3::int * interval '1 second'))::int AS here
           FROM council_messages WHERE author_kind = $1 AND created_at > now() - interval '1 hour'`, [p.author, threadId, limits.minSecondsBetween])).rows[0]!;
      if (recent.hour >= limits.perHour) throw new CouncilError("rate_limited", `${LABEL[p.author]} posted ${recent.hour} messages in the last hour (limit ${limits.perHour})`, 429);
      if (recent.here > 0) throw new CouncilError("rate_limited", `wait ${limits.minSecondsBetween} s between posts in one thread`, 429);
      const relay = p.channel.kind === "token" ? "direct" : "owner_relay";
      return insertMessage(c, { threadId, author: p.author, label: relay === "owner_relay" ? `${LABEL[p.author]} (relayed by owner)` : LABEL[p.author], relay,
        credentialId: p.channel.kind === "token" ? p.channel.tokenId : null, addressed, type, summary, adds, content });
    });
  } catch (error) {
    if (error instanceof CouncilError && error.code !== "rate_limited" && error.status === 409) {
      await pool.query("INSERT INTO council_thread_events (thread_id, kind, actor, reason) SELECT id, 'message_rejected', $2, $3 FROM council_threads WHERE id = $1",
        [threadId, p.author, `${error.code}${p.channel.kind === "owner_relay" ? " (relayed by owner)" : ""}: ${error.message}`.slice(0, 500)]).catch(() => undefined);
    }
    throw error;
  }
}

export async function threadEvent(pool: Pool, threadId: string, kind: "closed" | "reopened" | "kill_on" | "kill_off", reason?: unknown): Promise<ThreadDetail> {
  await need(pool);
  const why = typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : null;
  await inTx(pool, threadId, async (c) => {
    const { thread } = await threadForWrite(c, threadId);
    if (kind === "closed" && thread.status === "closed") return;
    if (kind === "reopened" && thread.status === "open") return;
    if ((kind === "kill_on" && thread.killed) || (kind === "kill_off" && !thread.killed)) return;
    await c.query("INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES ($1, $2, 'owner', $3)", [threadId, kind, why]);
  });
  return (await getThread(pool, threadId))!;
}

export async function setGlobalKill(pool: Pool, on: boolean, reason?: unknown): Promise<{ on: boolean; set_at: string | null; reason: string | null }> {
  await need(pool);
  const why = typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : null;
  if ((await globalKill(pool)).on !== on) await pool.query("INSERT INTO council_settings (global_kill, set_by, reason) VALUES ($1, 'owner', $2)", [on, why]);
  return globalKill(pool);
}

export async function threadEvents(db: Q, threadId: string): Promise<Array<Record<string, unknown>>> {
  return (await db.query("SELECT id::text, kind, actor, reason, created_at FROM council_thread_events WHERE thread_id = $1 ORDER BY id", [threadId])).rows;
}
