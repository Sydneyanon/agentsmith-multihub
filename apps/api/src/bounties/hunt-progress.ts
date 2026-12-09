import type { Pool } from "pg";
import { z } from "zod";

/**
 * Live hunt progress (migration 0056): the nightly hunt runs outside the hub (a cloud worker). While it runs it posts short progress
 * events, so the owner can watch it on Today.
 *
 * - submitHuntProgress: called only by the council participant route POST /v1/council/participant/hunt-progress, for claude only.
 *   Stores ONE event (append-only), at most HUNT_PROGRESS_PER_DAY in any 24 hours. Every text is stored as text: never fetched, never
 *   rendered as markup.
 * - huntLive: the owner route GET /v1/hunts/live (hub login, never public). The run shown is the newest run_key whose latest event is
 *   neither done nor stopped and is newer than RUN_WINDOW_MS; it is stale when its latest event is older than STALE_MS. Deploy-safe:
 *   without the table it answers installed: false and no run.
 * Display only: nothing here starts, stops, submits or fetches anything.
 */
export const HUNT_PROGRESS_PER_DAY = 2000;
export const RUN_WINDOW_MS = 6 * 60 * 60 * 1000;
export const STALE_MS = 20 * 60 * 1000;
/** events returned for the running run, newest kept, oldest first */
export const EVENTS_SHOWN = 40;
export const HUNT_STAGES = ["pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal", "grade", "learn", "done", "stopped"] as const;
export type HuntStage = (typeof HUNT_STAGES)[number];
export const FINAL_STAGES: ReadonlySet<string> = new Set(["done", "stopped"]);
export const COUNT_KEYS = ["claims", "proven", "certain", "probable", "leads", "tokens"] as const;
export type CountKey = (typeof COUNT_KEYS)[number];
export type Counts = Partial<Record<CountKey, number>>;
export const RUN_KEY_RE = /^[a-z0-9][a-z0-9._-]{2,119}$/;

/** one line: no control characters (newline, tab, NUL ...) */
const ONE_LINE = /^[^\u0000-\u001f\u007f]*$/;
const line = (max: number) => z.string().trim().min(1).max(max).regex(ONE_LINE, "one line, no control characters");
const count = z.number().int().min(0).max(1_000_000_000_000);
const files = z.number().int().min(0).max(2_147_483_647);
export const huntProgressBody = z.object({
  run_key: z.string().regex(RUN_KEY_RE, "lower-case letters, digits, dot, underscore and dash, 3 to 120 characters"),
  target: line(120),
  platform: line(40),
  mode: z.enum(["practice", "live"]),
  stage: z.enum(HUNT_STAGES),
  message: line(200),
  counts: z.object(Object.fromEntries(COUNT_KEYS.map((k) => [k, count.optional()])) as Record<CountKey, z.ZodOptional<typeof count>>).strict().optional(),
  files_done: files.optional(),
  files_total: files.optional(),
  next_run_at: z.string().datetime({ offset: true }).optional(),
}).strict();
export type HuntProgressBody = z.infer<typeof huntProgressBody>;

export class HuntProgressError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "HuntProgressError"; } }

/** claude's event (the route checks the participant too) */
export async function submitHuntProgress(pool: Pool, who: { participant: string; tokenId: string }, b: HuntProgressBody, now = new Date()): Promise<{ id: number; created_at: string }> {
  if (who.participant !== "claude") throw new HuntProgressError("participant_not_allowed", 403, "only claude posts hunt progress");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hunt_progress'))"); // the count and the insert are one step
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM hunt_progress WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= HUNT_PROGRESS_PER_DAY) throw new HuntProgressError("rate_limited", 429, `at most ${HUNT_PROGRESS_PER_DAY} hunt progress events in any 24 hours`);
    const counts = Object.fromEntries(COUNT_KEYS.filter((k) => b.counts?.[k] !== undefined).map((k) => [k, b.counts![k]]));
    const r = await client.query<{ id: string; created_at: Date }>(`INSERT INTO hunt_progress (run_key, target, platform, mode, stage, message, counts, files_done, files_total, next_run_at, created_by, created_token, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id, created_at`,
      [b.run_key, b.target, b.platform, b.mode, b.stage, b.message, JSON.stringify(counts), b.files_done ?? null, b.files_total ?? null, b.next_run_at ?? null, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    return { id: Number(r.rows[0]!.id), created_at: r.rows[0]!.created_at.toISOString() };
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

// ------------------------------------------------------------------------------------------------ the read model (pure, tested)
export interface ProgressEvent { id: number; run_key: string; target: string; platform: string; mode: "practice" | "live"; stage: HuntStage; message: string;
  counts: Counts; files_done: number | null; files_total: number | null; created_at: string }
export interface LiveRun { run_key: string; target: string; platform: string; mode: "practice" | "live"; started_at: string; last_at: string; stage: HuntStage; stale: boolean;
  counts: Counts; files_done: number | null; files_total: number | null; events: Array<{ at: string; stage: HuntStage; message: string }>; stages: Array<{ stage: HuntStage; first_at: string; last_at: string }> }
export interface FinishedRun { run_key: string; target: string; platform: string; mode: "practice" | "live"; started_at: string; finished_at: string; stage: HuntStage; counts: Counts; message: string }
export interface HuntLive { now: string; installed: boolean; run: LiveRun | null; last_finished: FinishedRun | null; next_run_at: string | null }
export interface RunHead { run_key: string; stage: string; created_at: string }

const order = (a: ProgressEvent, b: ProgressEvent) => a.created_at.localeCompare(b.created_at) || a.id - b.id;

/** the running run (newest non-final run whose latest event is inside the window) and the newest finished run, from each run's latest event */
export function pickRuns(heads: RunHead[], now: Date): { running: string | null; finished: string | null } {
  const sorted = [...heads].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const running = sorted.find((h) => !FINAL_STAGES.has(h.stage) && now.getTime() - Date.parse(h.created_at) < RUN_WINDOW_MS)?.run_key ?? null;
  const finished = sorted.find((h) => FINAL_STAGES.has(h.stage))?.run_key ?? null;
  return { running, finished };
}

/** counts: the latest value per key across the run's events (a key an event leaves out keeps its earlier value) */
export function latestCounts(events: ProgressEvent[]): Counts {
  const out: Counts = {};
  for (const e of [...events].sort(order)) for (const k of COUNT_KEYS) { const v = e.counts?.[k]; if (typeof v === "number") out[k] = v; }
  return out;
}
const latestOf = <K extends "files_done" | "files_total">(events: ProgressEvent[], k: K): number | null => {
  for (const e of [...events].sort(order).reverse()) if (e[k] !== null && e[k] !== undefined) return e[k];
  return null;
};

export function summariseRun(events: ProgressEvent[], now: Date): LiveRun | null {
  const ev = [...events].sort(order); if (!ev.length) return null;
  const first = ev[0]!; const last = ev[ev.length - 1]!;
  const stages: LiveRun["stages"] = [];
  for (const e of ev) { const s = stages.find((x) => x.stage === e.stage); if (s) s.last_at = e.created_at; else stages.push({ stage: e.stage, first_at: e.created_at, last_at: e.created_at }); }
  return { run_key: last.run_key, target: last.target, platform: last.platform, mode: last.mode, started_at: first.created_at, last_at: last.created_at, stage: last.stage,
    stale: now.getTime() - Date.parse(last.created_at) > STALE_MS, counts: latestCounts(ev), files_done: latestOf(ev, "files_done"), files_total: latestOf(ev, "files_total"),
    events: ev.slice(-EVENTS_SHOWN).map((e) => ({ at: e.created_at, stage: e.stage, message: e.message })), stages };
}

export function summariseFinished(events: ProgressEvent[]): FinishedRun | null {
  const ev = [...events].sort(order); if (!ev.length) return null;
  const first = ev[0]!; const last = ev[ev.length - 1]!;
  return { run_key: last.run_key, target: last.target, platform: last.platform, mode: last.mode, started_at: first.created_at, finished_at: last.created_at, stage: last.stage, counts: latestCounts(ev), message: last.message };
}

/** the newest next_run_at the worker posted, only while it is in the future */
export const futureOnly = (iso: string | null, now: Date): string | null => (iso && Date.parse(iso) > now.getTime() ? iso : null);

// ------------------------------------------------------------------------------------------------ the owner route's query
async function hasProgressTable(pool: Pool): Promise<boolean> {
  return (await pool.query<{ ok: boolean }>("SELECT to_regclass('public.hunt_progress') IS NOT NULL AS ok")).rows[0]?.ok === true;
}
const shape = (r: Record<string, unknown>): ProgressEvent => ({ id: Number(r.id), run_key: String(r.run_key), target: String(r.target), platform: String(r.platform), mode: r.mode as ProgressEvent["mode"],
  stage: r.stage as HuntStage, message: String(r.message), counts: (r.counts ?? {}) as Counts, files_done: r.files_done === null ? null : Number(r.files_done),
  files_total: r.files_total === null ? null : Number(r.files_total), created_at: (r.created_at as Date).toISOString() });

export async function huntLive(pool: Pool, now = new Date()): Promise<HuntLive> {
  const base = { now: now.toISOString() };
  if (!(await hasProgressTable(pool))) return { ...base, run: null, last_finished: null, next_run_at: null, installed: false };
  const heads = (await pool.query<{ run_key: string; stage: string; created_at: Date }>(`SELECT * FROM (SELECT DISTINCT ON (run_key) run_key, stage, created_at FROM hunt_progress
      ORDER BY run_key, created_at DESC, id DESC) h ORDER BY created_at DESC LIMIT 200`)).rows.map((r) => ({ run_key: r.run_key, stage: r.stage, created_at: r.created_at.toISOString() }));
  const pick = pickRuns(heads, now);
  const keys = [pick.running, pick.finished].filter((x): x is string => !!x);
  const events = keys.length ? (await pool.query(`SELECT id, run_key, target, platform, mode, stage, message, counts, files_done, files_total, created_at FROM hunt_progress
      WHERE run_key = ANY($1::text[]) ORDER BY created_at, id`, [keys])).rows.map(shape) : [];
  const next = (await pool.query<{ next_run_at: Date }>("SELECT next_run_at FROM hunt_progress WHERE next_run_at IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1")).rows[0]?.next_run_at ?? null;
  return { ...base, installed: true,
    run: pick.running ? summariseRun(events.filter((e) => e.run_key === pick.running), now) : null,
    last_finished: pick.finished ? summariseFinished(events.filter((e) => e.run_key === pick.finished)) : null,
    next_run_at: futureOnly(next ? next.toISOString() : null, now) };
}
