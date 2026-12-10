import type { Pool, PoolClient } from "pg";
import { z } from "zod";

/**
 * Submissions (migration 0058): a LIVE hunt ends with a ready-to-send package. The hub never sends anything: the owner sends each
 * package himself on the bounty platform and types the outcome back in; the worker learns from the closed outcomes.
 *
 * - submitPackage: the council participant route POST /v1/council/participant/submissions, claude only, live mode only, at most
 *   SUBMISSIONS_PER_DAY posts in any 24 hours. CREATE-ONLY: a repeat post of the same package_key replaces the package only while it is
 *   'ready' (409 package_not_ready otherwise). Its reply never carries the report back, and nothing the worker sends sets a status, a
 *   date or an outcome.
 * - listSubmissions / submissionDetail / changeStatus: the owner routes /v1/hunts/submissions... (hub login, never public). The list
 *   carries no report, proof or lesson text; the detail carries them; a status change follows the flow in STATUS_FLOW.
 * - outcomesFeed / acknowledgeOutcomes / listLessons: the worker's participant routes. The feed is every CLOSED submission not yet
 *   extracted, report and proof text included. The acknowledgement stores the worker's lesson and, in the same transaction, sets
 *   extracted_at and reduced_at and wipes report_text and proof_text (the title and the one-line summary stay). The lessons route
 *   returns every stored lesson.
 * SAFETY: report_text, proof_text and lesson_text never reach a log: a database error leaving this module is scrubbed (scrubDbError)
 * of the driver's `detail` ("Failing row contains ..."), `where` and any other field that can quote a value.
 */
export const SUBMISSIONS_PER_DAY = 50;
export const MAX_TEXT = 200_000;
export const MAX_LESSON = 20_000;
export const MAX_ACK = 20;
export const FEED_LIMIT = 50;
export const PACKAGE_KEY_RE = /^[a-z0-9][a-z0-9._-]{2,119}$/;
/** the run that made the package: the same key shape as hunt_progress and hunt_results (RUN_KEY_RE there) */
export const RUN_KEY_RE = /^[a-z0-9][a-z0-9._-]{2,119}$/;
export const BUG_CLASS_RE = /^[a-z0-9][a-z0-9_-]{0,59}$/;
export const STATUSES = ["ready", "not_sending", "sent", "more_info", "paid", "duplicate", "rejected"] as const;
export type SubmissionStatus = (typeof STATUSES)[number];
export const CLOSED: readonly SubmissionStatus[] = ["paid", "duplicate", "rejected", "not_sending"];
export const WAITING: readonly SubmissionStatus[] = ["sent", "more_info"];
export const ACTIONS = ["sent", "more_info", "paid", "duplicate", "rejected", "not_sending"] as const;
export type SubmissionAction = (typeof ACTIONS)[number];
/** the owner's status flow (the database's guard trigger enforces the same) */
export const STATUS_FLOW: Record<SubmissionStatus, readonly SubmissionStatus[]> = {
  ready: ["sent", "not_sending"], sent: ["more_info", "paid", "duplicate", "rejected"], more_info: ["sent", "paid", "duplicate", "rejected"],
  not_sending: [], paid: [], duplicate: [], rejected: [],
};

/** one line: no control characters (newline, tab, NUL ...) */
const ONE_LINE = /^[^\u0000-\u001f\u007f]*$/;
const line = (max: number) => z.string().trim().min(1).max(max).regex(ONE_LINE, "one line, no control characters");
/** long text: newlines and tabs allowed, no NUL */
const longText = (max: number) => z.string().min(1).max(max).refine((s) => !s.includes("\u0000"), "no NUL characters").refine((s) => s.trim().length > 0, "not blank");
const usd = z.number().finite().min(0).max(99_999_999_999_999).refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "whole cents at most");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "not a date");

export const submissionBody = z.object({
  mode: z.literal("live", { errorMap: () => ({ message: "packages are posted by live runs only (mode must be \"live\")" }) }),
  package_key: z.string().regex(PACKAGE_KEY_RE, "lower-case letters, digits, dot, underscore and dash, 3 to 120 characters"),
  programme: line(120),
  platform: line(40),
  bounty_program_id: z.string().uuid().nullable().optional(),
  run_key: z.string().regex(RUN_KEY_RE, "the run key: lower-case letters, digits, dot, underscore and dash, 3 to 120 characters").nullable().optional(),
  title: line(200),
  summary: line(300),
  bug_class: z.string().regex(BUG_CLASS_RE, "a short key: lower-case letters, digits, underscore and dash, at most 60"),
  amount_at_risk_usd: usd.nullable().optional(),
  report_text: longText(MAX_TEXT).nullable().optional(),
  proof_text: longText(MAX_TEXT).nullable().optional(),
}).strict();
export type SubmissionBody = z.infer<typeof submissionBody>;

export const ackBody = z.object({
  items: z.array(z.object({ package_key: z.string().regex(PACKAGE_KEY_RE), lesson_text: longText(MAX_LESSON) }).strict()).min(1).max(MAX_ACK)
    .refine((a) => new Set(a.map((x) => x.package_key)).size === a.length, "each package_key at most once"),
}).strict();
export type AckBody = z.infer<typeof ackBody>;

/** the owner's bodies, one per action */
export const actionBodies = {
  sent: z.object({ sent_on: day, platform_ref: line(200).optional() }).strict(),
  more_info: z.object({ note: line(500).optional() }).strict(),
  paid: z.object({ paid_usd: usd, outcome_on: day.optional(), note: line(500).optional() }).strict(),
  duplicate: z.object({ outcome_on: day.optional(), reason: line(500).optional() }).strict(),
  rejected: z.object({ outcome_on: day.optional(), reason: line(500) }).strict(),
  not_sending: z.object({ reason: line(500) }).strict(),
} as const;

export class SubmissionError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "SubmissionError"; } }

/**
 * A database error without anything that can quote a row: Postgres puts the failing row in `detail` and context in `where`; neither
 * may reach a log or a client. The code, the constraint and the column are kept (the routes map 23514 and friends to 400).
 */
export function scrubDbError(e: unknown): unknown {
  if (e instanceof SubmissionError || e instanceof z.ZodError) return e;
  const x = e as { code?: unknown; constraint?: unknown; column?: unknown; table?: unknown; routine?: unknown } | null;
  if (!x || typeof x !== "object" || typeof x.code !== "string") return new Error("submissions: unexpected failure");
  const out = new Error(`submissions: database error ${x.code}${typeof x.constraint === "string" ? ` (${x.constraint})` : ""}`) as Error & { code: string; constraint?: string; column?: string };
  out.code = x.code;
  if (typeof x.constraint === "string") out.constraint = x.constraint;
  if (typeof x.column === "string") out.column = x.column;
  return out;
}

async function tx<T>(pool: Pool, work: (c: PoolClient) => Promise<T>): Promise<T> {
  let client: PoolClient;
  try { client = await pool.connect(); } catch (e) { throw scrubDbError(e); }
  try {
    await client.query("BEGIN");
    const out = await work(client);
    await client.query("COMMIT");
    return out;
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw scrubDbError(e); } finally { client.release(); }
}
async function read<T>(work: () => Promise<T>): Promise<T> { try { return await work(); } catch (e) { throw scrubDbError(e); } }

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const toIso = (d: unknown): string | null => (d instanceof Date ? d.toISOString() : d === null || d === undefined ? null : String(d));
/** a SQL date read back as YYYY-MM-DD (node-pg returns a local-midnight Date; the column is a plain date) */
const toDay = (d: unknown): string | null => {
  if (d === null || d === undefined) return null;
  if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return String(d).slice(0, 10);
};
const toNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const isClosed = (s: string) => (CLOSED as readonly string[]).includes(s);

// ------------------------------------------------------------------------------------------------ the worker: create a package
export interface SubmitResult { package_key: string; created: boolean; status: "ready"; posts: number; updated_at: string }

export async function submitPackage(pool: Pool, who: { participant: string; tokenId: string }, b: SubmissionBody, now = new Date()): Promise<SubmitResult> {
  if (who.participant !== "claude") throw new SubmissionError("participant_not_allowed", 403, "only claude posts submissions");
  if (b.mode !== "live") throw new SubmissionError("live_only", 400, "packages are posted by live runs only");
  return tx(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hunt_submissions'))"); // the count, the check and the write are one step
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM hunt_submission_events WHERE by_who = 'claude' AND event IN ('created', 'replaced') AND created_at > $1::timestamptz - interval '24 hours'", [now])).rows[0]!.n;
    if (n >= SUBMISSIONS_PER_DAY) throw new SubmissionError("rate_limited", 429, `at most ${SUBMISSIONS_PER_DAY} submission posts in any 24 hours`);
    if (b.bounty_program_id) {
      const ok = (await client.query("SELECT 1 FROM bounty_programs WHERE id = $1", [b.bounty_program_id])).rowCount;
      if (!ok) throw new SubmissionError("unknown_bounty", 400, "bounty_program_id names no bounty record in the hub");
    }
    const had = (await client.query<{ status: string }>("SELECT status FROM hunt_submissions WHERE package_key = $1 FOR UPDATE", [b.package_key])).rows[0];
    if (had && had.status !== "ready") throw new SubmissionError("package_not_ready", 409, `this package is ${had.status.replace("_", " ")}: it can be replaced only while it is ready; a new package needs a new key`);
    const vals = [b.programme, b.platform, b.bounty_program_id ?? null, b.title, b.summary, b.bug_class, b.amount_at_risk_usd ?? null, b.report_text ?? null, b.proof_text ?? null, now, b.run_key ?? null];
    let row: { posts: number; updated_at: Date };
    if (had) {
      row = (await client.query<{ posts: number; updated_at: Date }>(`UPDATE hunt_submissions SET programme = $2, platform = $3, bounty_program_id = $4, title = $5, summary = $6, bug_class = $7,
          amount_at_risk_usd = $8, report_text = $9, proof_text = $10, posts = posts + 1, updated_at = $11, run_key = $12 WHERE package_key = $1 RETURNING posts, updated_at`, [b.package_key, ...vals])).rows[0]!;
    } else {
      row = (await client.query<{ posts: number; updated_at: Date }>(`INSERT INTO hunt_submissions (package_key, programme, platform, bounty_program_id, title, summary, bug_class, amount_at_risk_usd,
          report_text, proof_text, created_at, updated_at, run_key, created_by, created_token) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14) RETURNING posts, updated_at`,
        [b.package_key, ...vals, who.participant, who.tokenId])).rows[0]!;
    }
    await client.query("INSERT INTO hunt_submission_events (package_key, event, from_status, to_status, by_who, token_id, created_at) VALUES ($1,$2,$3,'ready','claude',$4,$5)",
      [b.package_key, had ? "replaced" : "created", had ? "ready" : null, who.tokenId, now]);
    return { package_key: b.package_key, created: !had, status: "ready" as const, posts: row.posts, updated_at: row.updated_at.toISOString() };
  });
}

// ------------------------------------------------------------------------------------------------ the owner
export interface SubmissionRow {
  package_key: string; programme: string; platform: string; bounty_program_id: string | null; run_key: string | null; title: string; summary: string; bug_class: string;
  amount_at_risk_usd: number | null; status: SubmissionStatus; sent_on: string | null; platform_ref: string | null; outcome_on: string | null;
  paid_usd: number | null; outcome_reason: string | null; not_sending_reason: string | null; has_report: boolean; has_proof: boolean;
  extracted_at: string | null; reduced_at: string | null; posts: number; created_at: string; updated_at: string; days_waiting: number | null;
}
export interface SubmissionCounts { ready: number; waiting: number; closed: number; paid_usd: number }
export interface SubmissionList { now: string; installed: boolean; counts: SubmissionCounts; items: SubmissionRow[] }
export interface SubmissionEvent { event: string; from_status: string | null; to_status: string; note: string | null; by_who: string; created_at: string }
export interface SubmissionDetail extends SubmissionRow { report_text: string | null; proof_text: string | null; lesson_text: string | null; events: SubmissionEvent[] }

/** whole days since `from` (a date or a time), or null */
export function daysSince(from: string | null, now: Date): number | null {
  if (!from) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00Z` : from);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}
/** ready: since the package arrived; sent / more information asked: since it was sent; closed: not waiting */
export function daysWaiting(r: Pick<SubmissionRow, "status" | "sent_on" | "created_at">, now: Date): number | null {
  if (r.status === "ready") return daysSince(r.created_at, now);
  if (r.status === "sent" || r.status === "more_info") return daysSince(r.sent_on, now);
  return null;
}
export function countsOf(rows: Array<Pick<SubmissionRow, "status" | "paid_usd">>): SubmissionCounts {
  return { ready: rows.filter((r) => r.status === "ready").length, waiting: rows.filter((r) => (WAITING as readonly string[]).includes(r.status)).length,
    closed: rows.filter((r) => isClosed(r.status)).length, paid_usd: Math.round(rows.reduce((a, r) => a + (r.status === "paid" ? r.paid_usd ?? 0 : 0), 0) * 100) / 100 };
}

/** the list columns: NEVER report_text, proof_text or lesson_text */
const LIST_COLUMNS = `package_key, programme, platform, bounty_program_id, run_key, title, summary, bug_class, amount_at_risk_usd, status, sent_on, platform_ref, outcome_on, paid_usd,
  outcome_reason, not_sending_reason, report_text IS NOT NULL AS has_report, proof_text IS NOT NULL AS has_proof, extracted_at, reduced_at, posts, created_at, updated_at`;
const shapeRow = (r: Record<string, unknown>, now: Date): SubmissionRow => {
  const row: SubmissionRow = {
    package_key: String(r.package_key), programme: String(r.programme), platform: String(r.platform), bounty_program_id: (r.bounty_program_id as string | null) ?? null, run_key: (r.run_key as string | null) ?? null,
    title: String(r.title), summary: String(r.summary), bug_class: String(r.bug_class), amount_at_risk_usd: toNum(r.amount_at_risk_usd), status: r.status as SubmissionStatus,
    sent_on: toDay(r.sent_on), platform_ref: (r.platform_ref as string | null) ?? null, outcome_on: toDay(r.outcome_on), paid_usd: toNum(r.paid_usd),
    outcome_reason: (r.outcome_reason as string | null) ?? null, not_sending_reason: (r.not_sending_reason as string | null) ?? null,
    has_report: r.has_report === true, has_proof: r.has_proof === true, extracted_at: toIso(r.extracted_at), reduced_at: toIso(r.reduced_at),
    posts: Number(r.posts), created_at: toIso(r.created_at)!, updated_at: toIso(r.updated_at)!, days_waiting: null,
  };
  row.days_waiting = daysWaiting(row, now);
  return row;
};
const installed = async (pool: Pool) => (await pool.query<{ ok: boolean }>("SELECT to_regclass('public.hunt_submissions') IS NOT NULL AS ok")).rows[0]?.ok === true;

export async function listSubmissions(pool: Pool, now = new Date()): Promise<SubmissionList> {
  return read(async () => {
    if (!(await installed(pool))) return { now: now.toISOString(), installed: false, counts: { ready: 0, waiting: 0, closed: 0, paid_usd: 0 }, items: [] };
    const items = (await pool.query(`SELECT ${LIST_COLUMNS} FROM hunt_submissions ORDER BY created_at DESC, id DESC LIMIT 500`)).rows.map((r) => shapeRow(r, now));
    const c = (await pool.query<{ ready: number; waiting: number; closed: number; paid: string | null }>(`SELECT count(*) FILTER (WHERE status = 'ready')::int AS ready,
        count(*) FILTER (WHERE status IN ('sent', 'more_info'))::int AS waiting, count(*) FILTER (WHERE status IN ('paid', 'duplicate', 'rejected', 'not_sending'))::int AS closed,
        coalesce(sum(paid_usd) FILTER (WHERE status = 'paid'), 0) AS paid FROM hunt_submissions`)).rows[0]!;
    return { now: now.toISOString(), installed: true, counts: { ready: c.ready, waiting: c.waiting, closed: c.closed, paid_usd: Number(c.paid ?? 0) }, items };
  });
}

export async function submissionDetail(pool: Pool, key: string, now = new Date()): Promise<SubmissionDetail | null> {
  return read(async () => {
    const r = (await pool.query(`SELECT ${LIST_COLUMNS}, report_text, proof_text, lesson_text FROM hunt_submissions WHERE package_key = $1`, [key])).rows[0];
    if (!r) return null;
    const events = (await pool.query("SELECT event, from_status, to_status, note, by_who, created_at FROM hunt_submission_events WHERE package_key = $1 ORDER BY id", [key])).rows
      .map((e) => ({ event: String(e.event), from_status: (e.from_status as string | null) ?? null, to_status: String(e.to_status), note: (e.note as string | null) ?? null, by_who: String(e.by_who), created_at: toIso(e.created_at)! }));
    return { ...shapeRow(r, now), report_text: (r.report_text as string | null) ?? null, proof_text: (r.proof_text as string | null) ?? null, lesson_text: (r.lesson_text as string | null) ?? null, events };
  });
}

const NEXT_WORDS: Record<SubmissionStatus, string> = {
  ready: "it is waiting to be sent: record \"I sent it\" or \"Not sending\"", sent: "it was sent: record what the platform answered",
  more_info: "they asked for more information: record \"I sent it\" again or what they answered", not_sending: "you decided not to send it; that is final",
  paid: "it was paid; that is final", duplicate: "it was a duplicate; that is final", rejected: "it was rejected; that is final",
};

/** the owner's status change; returns the updated row (no report text) */
export async function changeStatus(pool: Pool, key: string, action: SubmissionAction, rawBody: unknown, now = new Date()): Promise<SubmissionRow> {
  const today = utcDay(now);
  const notFuture = (d: string, what: string) => { if (d > utcDay(new Date(now.getTime() + 86_400_000))) throw new SubmissionError("invalid_date", 400, `${what} cannot be in the future`); };
  return tx(pool, async (client) => {
    const had = (await client.query<{ status: SubmissionStatus; sent_on: unknown }>("SELECT status, sent_on FROM hunt_submissions WHERE package_key = $1 FOR UPDATE", [key])).rows[0];
    if (!had) throw new SubmissionError("not_found", 404, "no submission with this key");
    const to: SubmissionStatus = action;
    if (!STATUS_FLOW[had.status].includes(to)) {
      const hint = had.status === "ready" && !["sent", "not_sending"].includes(to) ? "record \"I sent it\" first" : NEXT_WORDS[had.status];
      throw new SubmissionError("invalid_transition", 409, `cannot mark it ${to.replace("_", " ")}: ${hint}`);
    }
    const sentOn = toDay(had.sent_on);
    let set = ""; let vals: unknown[] = []; let note: string | null = null;
    const outcomeOn = (d: string | undefined) => {
      const o = d ?? today; notFuture(o, "the outcome date");
      if (sentOn && o < sentOn) throw new SubmissionError("invalid_date", 400, `the outcome date cannot be before the day it was sent (${sentOn})`);
      return o;
    };
    switch (action) {
      case "sent": {
        const b = actionBodies.sent.parse(rawBody ?? {}); notFuture(b.sent_on, "the day you sent it");
        // sent again after more information was asked: the first sending day stays (days waiting count from it); the reference may change
        set = had.status === "ready" ? "sent_on = $2, platform_ref = coalesce($3, platform_ref)" : "platform_ref = coalesce($3, platform_ref), sent_on = least(sent_on, $2::date)";
        vals = [b.sent_on, b.platform_ref ?? null]; note = [`sent on ${b.sent_on}`, b.platform_ref ? `reference ${b.platform_ref}` : null].filter(Boolean).join(", "); break;
      }
      case "more_info": { const b = actionBodies.more_info.parse(rawBody ?? {}); set = ""; note = b.note ?? null; break; }
      case "paid": { const b = actionBodies.paid.parse(rawBody ?? {}); set = "paid_usd = $2, outcome_on = $3, outcome_reason = $4"; vals = [b.paid_usd, outcomeOn(b.outcome_on), b.note ?? null]; note = `paid $${b.paid_usd}`; break; }
      case "duplicate": { const b = actionBodies.duplicate.parse(rawBody ?? {}); set = "outcome_on = $2, outcome_reason = $3"; vals = [outcomeOn(b.outcome_on), b.reason ?? null]; note = b.reason ?? null; break; }
      case "rejected": { const b = actionBodies.rejected.parse(rawBody ?? {}); set = "outcome_on = $2, outcome_reason = $3"; vals = [outcomeOn(b.outcome_on), b.reason]; note = b.reason; break; }
      case "not_sending": { const b = actionBodies.not_sending.parse(rawBody ?? {}); set = "outcome_on = $2, not_sending_reason = $3"; vals = [today, b.reason]; note = b.reason; break; }
    }
    const nextParam = vals.length + 2;
    const r = (await client.query(`UPDATE hunt_submissions SET status = $${nextParam}, ${set ? `${set}, ` : ""}updated_at = $${nextParam + 1} WHERE package_key = $1 RETURNING ${LIST_COLUMNS}`,
      [key, ...vals, to, now])).rows[0]!;
    await client.query("INSERT INTO hunt_submission_events (package_key, event, from_status, to_status, note, by_who, created_at) VALUES ($1,'status',$2,$3,$4,'owner',$5)",
      [key, had.status, to, note ? note.slice(0, 500) : null, now]);
    return shapeRow(r, now);
  });
}

// ------------------------------------------------------------------------------------------------ the worker: outcomes and lessons
export interface OutcomeItem {
  package_key: string; programme: string; platform: string; bug_class: string; title: string; summary: string;
  outcome: "paid" | "duplicate" | "rejected" | "not_sending"; reason: string | null; paid_usd: number | null; amount_at_risk_usd: number | null;
  sent_on: string | null; outcome_on: string | null; created_at: string; report_text: string | null; proof_text: string | null;
}
/** every CLOSED submission the worker has not acknowledged yet, oldest outcome first, with the full report and proof */
export async function outcomesFeed(pool: Pool): Promise<{ items: OutcomeItem[] }> {
  return read(async () => {
    const rows = (await pool.query(`SELECT package_key, programme, platform, bug_class, title, summary, status, outcome_reason, not_sending_reason, paid_usd, amount_at_risk_usd,
        sent_on, outcome_on, created_at, report_text, proof_text FROM hunt_submissions
      WHERE extracted_at IS NULL AND status IN ('paid', 'duplicate', 'rejected', 'not_sending') ORDER BY outcome_on, id LIMIT ${FEED_LIMIT}`)).rows;
    return { items: rows.map((r) => ({
      package_key: String(r.package_key), programme: String(r.programme), platform: String(r.platform), bug_class: String(r.bug_class), title: String(r.title), summary: String(r.summary),
      outcome: r.status as OutcomeItem["outcome"], reason: ((r.status === "not_sending" ? r.not_sending_reason : r.outcome_reason) as string | null) ?? null,
      paid_usd: toNum(r.paid_usd), amount_at_risk_usd: toNum(r.amount_at_risk_usd), sent_on: toDay(r.sent_on), outcome_on: toDay(r.outcome_on), created_at: toIso(r.created_at)!,
      report_text: (r.report_text as string | null) ?? null, proof_text: (r.proof_text as string | null) ?? null })) };
  });
}

/**
 * The worker took these lessons. All or nothing: an unknown key is 404 and an open submission is 409, and then nothing changes.
 * For each closed, unextracted key ONE UPDATE stores lesson_text, sets extracted_at and reduced_at and wipes report_text and
 * proof_text. A key already acknowledged is reported under `already` and left as it is (a retry is safe; its lesson is not replaced).
 */
export async function acknowledgeOutcomes(pool: Pool, who: { participant: string; tokenId: string }, b: AckBody, now = new Date()): Promise<{ acknowledged: string[]; already: string[] }> {
  if (who.participant !== "claude") throw new SubmissionError("participant_not_allowed", 403, "only claude acknowledges outcomes");
  return tx(pool, async (client) => {
    const keys = b.items.map((x) => x.package_key);
    const rows = (await client.query<{ package_key: string; status: string; extracted_at: Date | null }>("SELECT package_key, status, extracted_at FROM hunt_submissions WHERE package_key = ANY($1::text[]) ORDER BY package_key FOR UPDATE", [keys])).rows;
    const by = new Map(rows.map((r) => [r.package_key, r]));
    const missing = keys.filter((k) => !by.has(k));
    if (missing.length) throw new SubmissionError("not_found", 404, `no submission with key ${missing.slice(0, 5).join(", ")}`);
    const open = keys.filter((k) => !isClosed(by.get(k)!.status));
    if (open.length) throw new SubmissionError("not_closed", 409, `still open, never reduced: ${open.slice(0, 5).join(", ")}`);
    const acknowledged: string[] = []; const already: string[] = [];
    for (const item of b.items) {
      const r = by.get(item.package_key)!;
      if (r.extracted_at) { already.push(item.package_key); continue; }
      await client.query(`UPDATE hunt_submissions SET lesson_text = $2, extracted_at = $3, reduced_at = $3, report_text = NULL, proof_text = NULL, updated_at = $3
        WHERE package_key = $1 AND extracted_at IS NULL AND status IN ('paid', 'duplicate', 'rejected', 'not_sending')`, [item.package_key, item.lesson_text, now]);
      await client.query("INSERT INTO hunt_submission_events (package_key, event, from_status, to_status, note, by_who, token_id, created_at) VALUES ($1,'extracted',$2,$2,'lesson stored; report and proof wiped','claude',$3,$4)",
        [item.package_key, r.status, who.tokenId, now]);
      acknowledged.push(item.package_key);
    }
    return { acknowledged, already };
  });
}

export interface LessonItem { package_key: string; platform: string; bug_class: string; outcome: string; reason: string | null; paid_usd: number | null; amount_at_risk_usd: number | null; outcome_on: string | null; lesson_text: string }
/** every stored lesson, oldest first (the worker loads them at the start of every hunt) */
export async function listLessons(pool: Pool): Promise<{ items: LessonItem[] }> {
  return read(async () => {
    const rows = (await pool.query(`SELECT package_key, platform, bug_class, status, outcome_reason, not_sending_reason, paid_usd, amount_at_risk_usd, outcome_on, lesson_text
      FROM hunt_submissions WHERE lesson_text IS NOT NULL ORDER BY extracted_at, id LIMIT 2000`)).rows;
    return { items: rows.map((r) => ({ package_key: String(r.package_key), platform: String(r.platform), bug_class: String(r.bug_class), outcome: String(r.status),
      reason: ((r.status === "not_sending" ? r.not_sending_reason : r.outcome_reason) as string | null) ?? null, paid_usd: toNum(r.paid_usd), amount_at_risk_usd: toNum(r.amount_at_risk_usd),
      outcome_on: toDay(r.outcome_on), lesson_text: String(r.lesson_text) })) };
  });
}
