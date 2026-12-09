import type { Pool } from "pg";
import { z } from "zod";

/**
 * Hunt results (migration 0057): the nightly hunt runs outside the hub (a cloud worker). It posts each run's result when the run is
 * sealed and posts the same run again when it is graded; the owner reads them on the Results tab.
 *
 * - submitHuntResults: called only by the council participant route POST /v1/council/participant/hunt-results, for claude only.
 *   Upserts ONE row per run_key (the seal, then the grade) and logs the post; at most HUNT_RESULTS_PER_DAY posts in any 24 hours.
 *   mode, unseen and sealed_at are fixed at the first post and a graded run stays graded (409 otherwise; the database checks it too).
 *   SAFETY: a live run never carries claims (400 live_claims_not_allowed): live claims are unsubmitted bugs and belong only in the
 *   hunt reports (0054). Every text is stored as text: never fetched, never rendered as markup.
 * - huntResults: the owner route GET /v1/hunts/results (hub login, never public): the latest run in full, the last NIGHTS_SHOWN runs,
 *   the scorecard and the newest rule-change queue. Deploy-safe: without the table it answers installed: false.
 * Display only: nothing here starts, stops, submits or fetches anything.
 */
export const HUNT_RESULTS_PER_DAY = 200;
export const NIGHTS_SHOWN = 14;
export const MAX_ARMS = 12;
export const MAX_CLAIMS = 80;
export const MAX_RULES = 20;
export const LIST_KEYS = ["CERTAIN", "PROBABLE", "LEADS"] as const;
export type ListKey = (typeof LIST_KEYS)[number];
export const MISS_STAGES = ["stone_unturned", "examined_not_suspected", "suspected_dropped", "claimed_not_proven", "proven_judged_out", "caught", "false_in_list"] as const;
export type MissStage = (typeof MISS_STAGES)[number];
export const RUN_KEY_RE = /^[a-z0-9][a-z0-9._-]{2,119}$/;

/** one line: no control characters (newline, tab, NUL ...) */
const ONE_LINE = /^[^\u0000-\u001f\u007f]*$/;
const line = (max: number) => z.string().trim().min(1).max(max).regex(ONE_LINE, "one line, no control characters");
const int = z.number().int().min(0).max(2_147_483_647);
const bigCount = z.number().int().min(0).max(1_000_000_000_000);
const usd = z.number().finite().min(0).max(1_000_000_000_000);
const instant = z.string().datetime({ offset: true });
/** a calendar date (stored as midnight UTC) or a timestamp with a zone */
const dueDate = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "not a date"), instant]);

const listResult = z.object({ count: int, matched: int.nullable().optional(), payout_usd: usd.nullable().optional() }).strict()
  .refine((l) => l.matched === undefined || l.matched === null || l.matched <= l.count, { message: "matched cannot exceed count", path: ["matched"] });
const lists = z.object({ CERTAIN: listResult, PROBABLE: listResult, LEADS: listResult }).strict();
const arm = z.object({ candidate_id: line(80), label: line(80), info_only: z.boolean(), lists, tokens: bigCount.nullable().optional() }).strict();
const claim = z.object({
  id: line(40), title: line(160), list: z.enum(LIST_KEYS), proof_replays: z.boolean(),
  harm_text: line(200).nullable().optional(), matched: line(40).nullable().optional(), payout_usd: usd.nullable().optional(), note: line(200).nullable().optional(),
}).strict();
const miss = z.object({ stage: z.enum(MISS_STAGES), label: line(60), bugs: int, highs: int, payout_usd: usd }).strict();
const coverage = z.object({ stones: int, turned: int, unturned_value: int }).strict()
  .refine((c) => c.turned <= c.stones, { message: "turned cannot exceed stones", path: ["turned"] });
const rule = z.object({ id: line(80), label: line(120), status: z.enum(["testing", "waiting", "needs_owner"]), position: z.number().int().min(1).max(1000).nullable().optional() }).strict();

export const huntResultsBody = z.object({
  run_key: z.string().regex(RUN_KEY_RE, "lower-case letters, digits, dot, underscore and dash, 3 to 120 characters"),
  target: line(120),
  platform: line(40),
  mode: z.enum(["practice", "live"]),
  kind: z.enum(["past", "shadow", "holdout", "hack_replay", "live"]),
  sealed_at: instant,
  graded_at: instant.nullable().optional(),
  unseen: z.boolean(),
  grade_due: dueDate.nullable().optional(),
  judged_total: int.nullable().optional(),
  caught_total: int.nullable().optional(),
  claims_total: int,
  harm_stated: int.nullable().optional(),
  lists,
  tokens: bigCount.nullable().optional(),
  minutes: int.nullable().optional(),
  arms: z.array(arm).max(MAX_ARMS).optional(),
  claims: z.array(claim).max(MAX_CLAIMS).optional(),
  rule_queue: z.array(rule).max(MAX_RULES).optional(),
  miss_breakdown: z.array(miss).max(MISS_STAGES.length).refine((m) => new Set(m.map((x) => x.stage)).size === m.length, "each stage at most once").optional(),
  coverage: coverage.optional(),
}).strict()
  .refine((b) => !b.graded_at || Date.parse(b.graded_at) >= Date.parse(b.sealed_at), { message: "graded_at cannot be before sealed_at", path: ["graded_at"] });
export type HuntResultsBody = z.infer<typeof huntResultsBody>;

export class HuntResultsError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "HuntResultsError"; } }

/** SAFETY: a live run's claims are unsubmitted bugs; they belong only in the hunt reports, never here. */
export function assertNoLiveClaims(b: Pick<HuntResultsBody, "mode" | "claims">): void {
  if (b.mode === "live" && (b.claims?.length ?? 0) > 0) throw new HuntResultsError("live_claims_not_allowed", 400, "a live run carries no claims here: live claims are unsubmitted bugs and belong only in the hunt report");
}
const iso = (s: string | null | undefined): string | null => (s ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s).toISOString() : null);

export interface SubmitResult { id: number; run_key: string; created: boolean; posts: number; updated_at: string }

/** claude's post of one run (the route checks the participant too): the first post inserts the run, a later one replaces its content */
export async function submitHuntResults(pool: Pool, who: { participant: string; tokenId: string }, b: HuntResultsBody, now = new Date()): Promise<SubmitResult> {
  if (who.participant !== "claude") throw new HuntResultsError("participant_not_allowed", 403, "only claude posts hunt results");
  assertNoLiveClaims(b);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hunt_results'))"); // the count, the check and the write are one step
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM hunt_result_posts WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= HUNT_RESULTS_PER_DAY) throw new HuntResultsError("rate_limited", 429, `at most ${HUNT_RESULTS_PER_DAY} hunt result posts in any 24 hours`);
    const had = (await client.query<{ mode: string; unseen: boolean; sealed_at: Date; graded_at: Date | null }>("SELECT mode, unseen, sealed_at, graded_at FROM hunt_results WHERE run_key = $1 FOR UPDATE", [b.run_key])).rows[0];
    if (had) {
      if (had.mode !== b.mode || had.unseen !== b.unseen || had.sealed_at.getTime() !== Date.parse(b.sealed_at))
        throw new HuntResultsError("run_fixed", 409, "mode, unseen and sealed_at are fixed at the run's first post");
      if (had.graded_at && !b.graded_at) throw new HuntResultsError("run_fixed", 409, "this run is graded; a later post must carry graded_at");
    }
    const r = await client.query<{ id: string; created: boolean; posts: number; updated_at: Date }>(`INSERT INTO hunt_results (run_key, target, platform, mode, kind, sealed_at, graded_at, unseen, grade_due,
        judged_total, caught_total, claims_total, harm_stated, lists, tokens, minutes, arms, claims, rule_queue, miss_breakdown, coverage, created_by, created_token, created_at, updated_token, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$23,$24)
      ON CONFLICT (run_key) DO UPDATE SET target = EXCLUDED.target, platform = EXCLUDED.platform, kind = EXCLUDED.kind, graded_at = EXCLUDED.graded_at, grade_due = EXCLUDED.grade_due,
        judged_total = EXCLUDED.judged_total, caught_total = EXCLUDED.caught_total, claims_total = EXCLUDED.claims_total, harm_stated = EXCLUDED.harm_stated, lists = EXCLUDED.lists,
        tokens = EXCLUDED.tokens, minutes = EXCLUDED.minutes, arms = EXCLUDED.arms, claims = EXCLUDED.claims, rule_queue = EXCLUDED.rule_queue,
        miss_breakdown = EXCLUDED.miss_breakdown, coverage = EXCLUDED.coverage,
        posts = hunt_results.posts + 1, updated_token = EXCLUDED.updated_token, updated_at = EXCLUDED.updated_at
      RETURNING id, (xmax = 0) AS created, posts, updated_at`,
      [b.run_key, b.target, b.platform, b.mode, b.kind, b.sealed_at, b.graded_at ?? null, b.unseen, iso(b.grade_due),
        b.judged_total ?? null, b.caught_total ?? null, b.claims_total, b.harm_stated ?? null, JSON.stringify(normLists(b.lists)), b.tokens ?? null, b.minutes ?? null,
        JSON.stringify((b.arms ?? []).map((a) => ({ candidate_id: a.candidate_id, label: a.label, info_only: a.info_only, lists: normLists(a.lists), tokens: a.tokens ?? null }))),
        JSON.stringify((b.claims ?? []).map((c) => ({ id: c.id, title: c.title, list: c.list, proof_replays: c.proof_replays, harm_text: c.harm_text ?? null, matched: c.matched ?? null, payout_usd: c.payout_usd ?? null, note: c.note ?? null }))),
        b.rule_queue === undefined ? null : JSON.stringify(b.rule_queue.map((q) => ({ id: q.id, label: q.label, status: q.status, position: q.position ?? null }))),
        b.miss_breakdown === undefined ? null : JSON.stringify(orderMisses(b.miss_breakdown)),
        b.coverage === undefined ? null : JSON.stringify({ stones: b.coverage.stones, turned: b.coverage.turned, unturned_value: b.coverage.unturned_value }),
        who.participant, who.tokenId, now]);
    await client.query("INSERT INTO hunt_result_posts (run_key, graded, created_by, created_token, created_at) VALUES ($1,$2,$3,$4,$5)", [b.run_key, !!b.graded_at, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    const row = r.rows[0]!;
    return { id: Number(row.id), run_key: b.run_key, created: row.created, posts: row.posts, updated_at: row.updated_at.toISOString() };
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

// ------------------------------------------------------------------------------------------------ the read model (pure, tested)
export interface ListResult { count: number; matched: number | null; payout_usd: number | null }
export type Lists = Record<ListKey, ListResult>;
export interface Arm { candidate_id: string; label: string; info_only: boolean; lists: Lists; tokens: number | null }
export interface Claim { id: string; title: string; list: ListKey; proof_replays: boolean; harm_text: string | null; matched: string | null; payout_usd: number | null; note: string | null }
export interface MissItem { stage: MissStage; label: string; bugs: number; highs: number; payout_usd: number }
export interface Coverage { stones: number; turned: number; unturned_value: number }
/** stage order, as documented */
export const orderMisses = <T extends { stage: MissStage }>(m: T[]): T[] => [...m].sort((a, b) => MISS_STAGES.indexOf(a.stage) - MISS_STAGES.indexOf(b.stage))
  .map((x) => ({ ...x }));
export interface RuleItem { id: string; label: string; status: "testing" | "waiting" | "needs_owner"; position: number | null }
export interface ResultRun {
  run_key: string; target: string; platform: string; mode: "practice" | "live"; kind: "past" | "shadow" | "holdout" | "hack_replay" | "live";
  sealed_at: string; graded_at: string | null; unseen: boolean; grade_due: string | null;
  judged_total: number | null; caught_total: number | null; claims_total: number; harm_stated: number | null; lists: Lists;
  tokens: number | null; minutes: number | null; arms: Arm[]; claims: Claim[]; rule_queue: RuleItem[] | null;
  miss_breakdown: MissItem[] | null; coverage: Coverage | null; posts: number; updated_at: string;
}
/** a night carries its miss breakdown too (counts per stage, never a claim), so Today's film can find the failing step over recent nights */
export type Night = Pick<ResultRun, "run_key" | "target" | "mode" | "kind" | "sealed_at" | "graded_at" | "judged_total" | "caught_total" | "lists" | "miss_breakdown">;
export interface Scorecard { unseen_graded: number; sealed_waiting: number; next_grade_due: string | null; practice_runs: number }
export interface LossLedger { unseen: MissItem[]; practice: MissItem[] }
/**
 * The newest run of each mode in full, so Today's film can replay the last practice run and the last real-bounty run side by side when
 * the newest run of all is the other mode. A live run here carries no claims (refused at the door), exactly as in `latest`.
 */
export interface LatestByMode { practice: ResultRun | null; live: ResultRun | null }
export interface HuntResults { now: string; installed: boolean; latest: ResultRun | null; latest_by_mode: LatestByMode; nights: Night[]; scorecard: Scorecard; rule_queue: RuleItem[]; loss_ledger: LossLedger }

/**
 * The loss ledger: per-stage sums of miss_breakdown over every GRADED run, unseen and practice apart, in stage order. A stage's label is
 * the one the newest such run gave it. Runs without a breakdown add nothing.
 */
export function lossLedger(rows: Array<{ unseen: boolean; graded_at: string | null; sealed_at: string; miss_breakdown: MissItem[] | null }>): LossLedger {
  const sum = (unseen: boolean): MissItem[] => {
    const acc = new Map<MissStage, MissItem>();
    for (const r of [...rows].filter((x) => x.unseen === unseen && x.graded_at && x.miss_breakdown?.length).sort((a, b) => b.sealed_at.localeCompare(a.sealed_at))) {
      for (const m of r.miss_breakdown!) {
        const had = acc.get(m.stage);
        if (had) { had.bugs += m.bugs; had.highs += m.highs; had.payout_usd = Math.round((had.payout_usd + m.payout_usd) * 100) / 100; }
        else acc.set(m.stage, { stage: m.stage, label: m.label, bugs: m.bugs, highs: m.highs, payout_usd: m.payout_usd });
      }
    }
    return orderMisses([...acc.values()]);
  };
  return { unseen: sum(true), practice: sum(false) };
}

const normList = (l: { count: number; matched?: number | null | undefined; payout_usd?: number | null | undefined } | undefined): ListResult => ({ count: l?.count ?? 0, matched: l?.matched ?? null, payout_usd: l?.payout_usd ?? null });
export const normLists = (l: Partial<Record<ListKey, { count: number; matched?: number | null | undefined; payout_usd?: number | null | undefined }>> | null | undefined): Lists =>
  ({ CERTAIN: normList(l?.CERTAIN), PROBABLE: normList(l?.PROBABLE), LEADS: normList(l?.LEADS) });
/** newest first: by sealed_at, then by id */
const newest = (a: { sealed_at: string; id: number }, b: { sealed_at: string; id: number }) => b.sealed_at.localeCompare(a.sealed_at) || b.id - a.id;

/** scorecard over every run: unseen graded, unseen still waiting (and the earliest grade due among them), practice runs */
export function scorecard(rows: Array<{ unseen: boolean; graded_at: string | null; grade_due: string | null }>): Scorecard {
  const waiting = rows.filter((r) => r.unseen && !r.graded_at);
  const due = waiting.map((r) => r.grade_due).filter((x): x is string => !!x).sort();
  return { unseen_graded: rows.filter((r) => r.unseen && !!r.graded_at).length, sealed_waiting: waiting.length, next_grade_due: due[0] ?? null, practice_runs: rows.filter((r) => !r.unseen).length };
}

/** the whole read model from the stored rows (any order) */
export function buildResults(rows: Array<ResultRun & { id: number }>, now: Date): HuntResults {
  const sorted = [...rows].sort(newest);
  const strip = ({ id: _id, ...r }: ResultRun & { id: number }): ResultRun => r;
  const latest = sorted[0] ? strip(sorted[0]) : null;
  const newestOf = (mode: ResultRun["mode"]) => { const r = sorted.find((x) => x.mode === mode); return r ? strip(r) : null; };
  const nights = sorted.slice(0, NIGHTS_SHOWN).reverse().map((r) => ({ run_key: r.run_key, target: r.target, mode: r.mode, kind: r.kind, sealed_at: r.sealed_at, graded_at: r.graded_at, judged_total: r.judged_total, caught_total: r.caught_total, lists: r.lists, miss_breakdown: r.miss_breakdown }));
  return { now: now.toISOString(), installed: true, latest, latest_by_mode: { practice: newestOf("practice"), live: newestOf("live") }, nights, scorecard: scorecard(rows), rule_queue: sorted.find((r) => r.rule_queue !== null)?.rule_queue ?? [], loss_ledger: lossLedger(rows) };
}

// ------------------------------------------------------------------------------------------------ the owner route's query
const toIso = (d: unknown): string | null => (d instanceof Date ? d.toISOString() : d === null || d === undefined ? null : String(d));
const toNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const shape = (r: Record<string, unknown>): ResultRun & { id: number } => ({
  id: Number(r.id), run_key: String(r.run_key), target: String(r.target), platform: String(r.platform), mode: r.mode as ResultRun["mode"], kind: r.kind as ResultRun["kind"],
  sealed_at: toIso(r.sealed_at)!, graded_at: toIso(r.graded_at), unseen: r.unseen === true, grade_due: toIso(r.grade_due),
  judged_total: toNum(r.judged_total), caught_total: toNum(r.caught_total), claims_total: Number(r.claims_total), harm_stated: toNum(r.harm_stated), lists: normLists(r.lists as Lists),
  tokens: toNum(r.tokens), minutes: toNum(r.minutes), arms: ((r.arms ?? []) as Arm[]).map((a) => ({ ...a, lists: normLists(a.lists), tokens: a.tokens ?? null })),
  claims: (r.claims ?? []) as Claim[], rule_queue: (r.rule_queue ?? null) as RuleItem[] | null,
  miss_breakdown: (r.miss_breakdown ?? null) as MissItem[] | null, coverage: (r.coverage ?? null) as Coverage | null, posts: Number(r.posts), updated_at: toIso(r.updated_at)!,
});

export const EMPTY_SCORECARD: Scorecard = { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 0 };

export async function huntResults(pool: Pool, now = new Date()): Promise<HuntResults> {
  const installed = (await pool.query<{ ok: boolean }>("SELECT to_regclass('public.hunt_results') IS NOT NULL AS ok")).rows[0]?.ok === true;
  if (!installed) return { now: now.toISOString(), installed: false, latest: null, latest_by_mode: { practice: null, live: null }, nights: [], scorecard: { ...EMPTY_SCORECARD }, rule_queue: [], loss_ledger: { unseen: [], practice: [] } };
  // the newest NIGHTS_SHOWN runs in full, the newest run that carried a rule queue, and the scorecard counts over every run
  const recent = (await pool.query(`SELECT * FROM hunt_results ORDER BY sealed_at DESC, id DESC LIMIT ${NIGHTS_SHOWN}`)).rows.map(shape);
  const out = buildResults(recent, now);
  if (!recent.some((r) => r.rule_queue !== null)) {
    const q = (await pool.query("SELECT rule_queue FROM hunt_results WHERE rule_queue IS NOT NULL ORDER BY sealed_at DESC, id DESC LIMIT 1")).rows[0];
    out.rule_queue = (q?.rule_queue ?? []) as RuleItem[];
  }
  const sc = (await pool.query<{ unseen_graded: number; sealed_waiting: number; next_grade_due: Date | null; practice_runs: number }>(`SELECT
      count(*) FILTER (WHERE unseen AND graded_at IS NOT NULL)::int AS unseen_graded, count(*) FILTER (WHERE unseen AND graded_at IS NULL)::int AS sealed_waiting,
      min(grade_due) FILTER (WHERE unseen AND graded_at IS NULL) AS next_grade_due, count(*) FILTER (WHERE NOT unseen)::int AS practice_runs FROM hunt_results`)).rows[0]!;
  // the loss ledger runs over every graded run, not only the newest NIGHTS_SHOWN
  const graded = (await pool.query("SELECT unseen, graded_at, sealed_at, miss_breakdown FROM hunt_results WHERE graded_at IS NOT NULL AND miss_breakdown IS NOT NULL")).rows
    .map((r) => ({ unseen: r.unseen === true, graded_at: toIso(r.graded_at), sealed_at: toIso(r.sealed_at)!, miss_breakdown: r.miss_breakdown as MissItem[] }));
  out.loss_ledger = lossLedger(graded);
  out.scorecard = { unseen_graded: sc.unseen_graded, sealed_waiting: sc.sealed_waiting, next_grade_due: sc.next_grade_due ? sc.next_grade_due.toISOString() : null, practice_runs: sc.practice_runs };
  return out;
}
