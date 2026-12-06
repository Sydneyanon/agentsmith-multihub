import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { CAPABILITIES } from "../engine/capabilities.js";
import { normaliseUrl } from "./canonical.js";
import { amountsIn, parseTierText } from "./money.js";
import { recomputeProgram, upsertObservation } from "./store.js";
import { BountyError, emptyOpportunity } from "./types.js";

/**
 * Suggested bounties (migration 0053): Grok's X scout proposes announcements; the owner approves or dismisses each one.
 *
 * - submitSuggestion: called only by the council participant route, for grok only. It stores one row (status 'suggested', source
 *   'x-scout'), one per normalised URL, at most SUGGESTIONS_PER_DAY in any 24 hours. It NEVER fetches a URL: URLs are parsed as text.
 * - decideSuggestion: owner only. Approve hands the suggestion to the normal intake (upsertObservation + recomputeProgram, source
 *   'x-scout', exactly as a collected listing), still without fetching anything; reject keeps the row with an optional one-line
 *   reason, which grok reads back (scoutView) so the scout learns. A decision is final.
 * - submitScoutRun / scoutRuns: the scout's run log (grok only, SCOUT_RUNS_PER_DAY), shown on the hub's Scout panel.
 * - coverage / capabilityGaps: needed_capability against the engine inventory (active CAPABILITIES), computed when read. A gap with
 *   at least GAP_COUNT suggestions, or one at GAP_REWARD_USD or more, is "proposal due": the Brain's loop proposal (LX ledger) is a
 *   committed change a Claude session writes from this evidence; this module writes nothing outside bounty_suggestions.
 * Nothing here starts research, touches autopilot or research_mode, or hunts a target.
 */
export const SUGGESTIONS_PER_DAY = 50;
export const GAP_COUNT = 3;
export const GAP_REWARD_USD = 50_000;
export const SOURCE_KEY = "x-scout";

/** a URL as text only: http(s), no credentials, at most 2048 characters. Parsed, never requested. */
const textUrl = z.string().trim().min(1).max(2048).refine((s) => {
  try { const u = new URL(s); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && !!u.hostname; } catch { return false; }
}, { message: "an http(s) URL without credentials" });
export const suggestionBody = z.object({
  title: z.string().trim().min(1).max(300),
  url: textUrl,
  source_url: textUrl,
  platform: z.string().trim().min(1).max(120),
  max_reward_text: z.string().trim().max(200),
  scope_summary: z.string().trim().max(4000),
  code_url: textUrl.nullable(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, "YYYY-MM-DD or an ISO date-time").nullable(),
  kind: z.enum(["contract", "web", "other"]),
  needed_capability: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "a slug such as solidity-reentrancy, rust-anchor or web-api-auth"),
}).strict();
export type SuggestionBody = z.infer<typeof suggestionBody>;

export type SuggestionRow = { id: string; title: string; url: string; source_url: string; platform: string; max_reward_text: string; scope_summary: string; code_url: string | null;
  deadline: string | null; kind: "contract" | "web" | "other"; needed_capability: string; source: string; created_by: string; created_at: string; status: "suggested" | "approved" | "rejected";
  decided_by: string | null; decided_at: string | null; decision_note: string | null; program_id: string | null };
const COLS = `s.id, title, url, source_url, platform, max_reward_text, scope_summary, code_url, to_char(deadline, 'YYYY-MM-DD') AS deadline, kind, needed_capability, source, created_by,
  s.created_at, status, decided_by, decided_at, decision_note, program_id`;
const shape = (r: Record<string, unknown>): SuggestionRow => ({ ...(r as SuggestionRow), created_at: (r.created_at as Date).toISOString(), decided_at: r.decided_at ? (r.decided_at as Date).toISOString() : null });

// ----- engine coverage -----
/** classes that describe a process step, not a bug class a target can need */
const PROCESS_CLASSES = new Set(["architecture-map", "reproduction", "challenge", "duplicate-check"]);
/** every engine in the inventory works on Solidity / EVM code */
const COVERED_LANGUAGES = ["solidity", "evm"];
export type Coverage = { capability: string; covered: boolean; engines: string[]; reason: string };
export function coverage(capability: string, capabilities = CAPABILITIES): Coverage {
  const m = /^([a-z0-9]+)-(.+)$/.exec(capability);
  const lang = m?.[1] ?? capability; const cls = m?.[2] ?? null;
  if (!COVERED_LANGUAGES.includes(lang)) return { capability, covered: false, engines: [], reason: `capability gap: no engine works on ${lang} targets (every engine in the inventory is Solidity/EVM)` };
  if (!cls || PROCESS_CLASSES.has(cls)) return { capability, covered: false, engines: [], reason: `capability gap: "${capability}" names no bug class an engine checks` };
  const engines = capabilities.filter((c) => c.status === "active" && c.classes.includes(cls)).map((c) => c.id).sort();
  return engines.length ? { capability, covered: true, engines, reason: `covered by ${engines.join(", ")}` }
    : { capability, covered: false, engines: [], reason: `capability gap: no active engine checks ${cls}` };
}

/** the reward as written, in USD, only when the text says USD (or $ / a USD stablecoin); otherwise null (unknown, not zero) */
export function rewardUsd(text: string): number | null {
  if (!/\$|\busd[ct]?\b/i.test(text)) return null;
  const a = amountsIn(text); return a.length ? Math.max(...a) : null;
}

export type Gap = { capability: string; reason: string; count: number; reward_usd_max: number | null; reward_usd_total: number; reward_unknown: number;
  proposal_due: boolean; due_reason: string | null; evidence: Array<{ id: string; title: string; url: string; source_url: string; max_reward_text: string; status: string; created_at: string }> };
/** capability gaps over suggestions not rejected, by capability, heaviest (reward, then count) first */
export function capabilityGaps(rows: SuggestionRow[], capabilities = CAPABILITIES): Gap[] {
  const by = new Map<string, Gap>();
  for (const r of rows) {
    if (r.status === "rejected") continue;
    const c = coverage(r.needed_capability, capabilities); if (c.covered) continue;
    const g = by.get(r.needed_capability) ?? { capability: r.needed_capability, reason: c.reason, count: 0, reward_usd_max: null, reward_usd_total: 0, reward_unknown: 0, proposal_due: false, due_reason: null, evidence: [] };
    const usd = rewardUsd(r.max_reward_text);
    g.count += 1;
    if (usd === null) g.reward_unknown += 1; else { g.reward_usd_total += usd; g.reward_usd_max = Math.max(g.reward_usd_max ?? 0, usd); }
    g.evidence.push({ id: r.id, title: r.title, url: r.url, source_url: r.source_url, max_reward_text: r.max_reward_text, status: r.status, created_at: r.created_at });
    by.set(r.needed_capability, g);
  }
  for (const g of by.values()) {
    const why = [g.count >= GAP_COUNT ? `${g.count} suggestions (at least ${GAP_COUNT})` : null, (g.reward_usd_max ?? 0) >= GAP_REWARD_USD ? `one at $${g.reward_usd_max!.toLocaleString("en-US")} (at least $${GAP_REWARD_USD.toLocaleString("en-US")})` : null].filter(Boolean);
    g.proposal_due = why.length > 0; g.due_reason = why.length ? `${why.join("; ")}: a loop proposal "new engine candidate for ${g.capability}" is due` : null;
  }
  return [...by.values()].sort((a, b) => b.reward_usd_total - a.reward_usd_total || b.count - a.count || a.capability.localeCompare(b.capability));
}

// ----- store -----
export class SuggestionError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "SuggestionError"; } }

/** grok's submission (the route checks the participant). Returns the stored row, or the existing one for a URL already suggested. */
export async function submitSuggestion(pool: Pool, who: { participant: string; tokenId: string }, body: SuggestionBody, now = new Date()): Promise<{ created: boolean; suggestion: SuggestionRow & { coverage: Coverage } }> {
  if (who.participant !== "grok") throw new SuggestionError("participant_not_allowed", 403, "only grok submits bounty suggestions");
  const key = normaliseUrl(body.url); if (!key) throw new SuggestionError("invalid_url", 400, "url is not an http(s) URL");
  const deadline = body.deadline ? body.deadline.slice(0, 10) : null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('bounty_suggestions'))"); // the count and the insert are one step
    const existing = await client.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE url_key = $1`, [key]);
    if (existing.rows[0]) { await client.query("COMMIT"); const s = shape(existing.rows[0]); return { created: false, suggestion: { ...s, coverage: coverage(s.needed_capability) } }; }
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM bounty_suggestions WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= SUGGESTIONS_PER_DAY) throw new SuggestionError("rate_limited", 429, `at most ${SUGGESTIONS_PER_DAY} suggestions in any 24 hours`);
    const ins = await client.query(`INSERT INTO bounty_suggestions (title, url, url_key, source_url, platform, max_reward_text, scope_summary, code_url, deadline, kind, needed_capability, created_by, created_token, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING ${COLS.replace(/\bs\./g, "")}`,
      [body.title, body.url, key, body.source_url, body.platform, body.max_reward_text, body.scope_summary, body.code_url, deadline, body.kind, body.needed_capability, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    const s = shape(ins.rows[0]); return { created: true, suggestion: { ...s, coverage: coverage(s.needed_capability) } };
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

/** what happened after the decision: an approval is in the intake until research is linked to its programme */
export type NextStep = "none" | "in the intake" | "research started";
export async function listSuggestions(pool: Pool, status?: SuggestionRow["status"]): Promise<{ items: Array<SuggestionRow & { coverage: Coverage; next: NextStep }>; gaps: Gap[]; rules: Record<string, unknown> }> {
  const rows = (await pool.query(`SELECT ${COLS}, (SELECT count(*)::int FROM bounty_research_links l WHERE l.bounty_program_id = s.program_id) AS research
    FROM bounty_suggestions s ORDER BY created_at DESC`)).rows as Array<Record<string, unknown> & { research: number }>;
  const all = rows.map((r) => ({ ...shape(r), research: r.research }));
  const next = (r: SuggestionRow & { research: number }): NextStep => r.status !== "approved" ? "none" : r.research > 0 ? "research started" : "in the intake";
  return { items: all.filter((r) => !status || r.status === status).map(({ research, ...r }) => ({ ...r, coverage: coverage(r.needed_capability), next: next({ ...r, research }) })), gaps: capabilityGaps(all),
    rules: { per_day: SUGGESTIONS_PER_DAY, gap_count: GAP_COUNT, gap_reward_usd: GAP_REWARD_USD, gaps_count: "suggestions not rejected whose needed_capability no active engine covers",
      proposal: "a due gap is written to the loop ledger (LX) as a committed change; it then follows candidate, fixed controls and Grok's held-out grade. Web/API engines work offline only; live testing stays TSK-only." } };
}

/** the observation an approval records: the scout's fields as stated, nothing fetched, everything else unresolved */
export function suggestionOpportunity(s: SuggestionRow) {
  const item = emptyOpportunity(`${SOURCE_KEY}:${s.id}`, s.title);
  const tier = parseTierText(s.max_reward_text);
  item.platform = s.platform; item.officialUrl = s.url; item.otherUrls = s.code_url ? [s.code_url] : [];
  item.rewardText = s.max_reward_text || null; item.maxReward = tier.max; item.rewardCurrency = tier.max !== null && rewardUsd(s.max_reward_text) !== null ? "USD" : null;
  item.rewardType = tier.max !== null && /up to/i.test(s.max_reward_text) ? "up_to" : null;
  item.description = s.scope_summary || null; item.sourceTitle = s.title; item.sourceAuthor = "x-scout (grok)";
  item.assetTypes = s.kind === "contract" ? ["smart contract"] : s.kind === "web" ? ["websites & apps"] : [];
  item.unresolved = [...(item.maxReward === null ? ["maxReward"] : []), "statusClaim", "kycRequired"];
  return item;
}

export async function decideSuggestion(pool: Pool, id: string, decision: "approve" | "reject", by: string, note: string | null, now = new Date()): Promise<SuggestionRow & { coverage: Coverage }> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE s.id = $1 FOR UPDATE`, [id]);
    if (!cur.rows[0]) throw new BountyError("not_found", "suggestion not found");
    const s = shape(cur.rows[0]);
    if (s.status !== "suggested") throw new BountyError("invalid_state", `suggestion is already ${s.status}`);
    let programId: string | null = null;
    if (decision === "approve") {
      const u = await upsertObservation(client, { sourceKey: SOURCE_KEY, item: suggestionOpportunity(s), extractionMethod: "x-scout suggestion approved by the owner (nothing fetched)", sourceUrl: s.source_url, now });
      await recomputeProgram(client, u.programId, now, { sourceKey: SOURCE_KEY });
      programId = u.programId;
    }
    const r = await client.query(`UPDATE bounty_suggestions SET status = $2, decided_by = $3, decided_at = $4, decision_note = $5, program_id = $6 WHERE id = $1 RETURNING ${COLS.replace(/\bs\./g, "")}`,
      [id, decision === "approve" ? "approved" : "rejected", by, now, note, programId]);
    await client.query("COMMIT");
    const d = shape(r.rows[0]); return { ...d, coverage: coverage(d.needed_capability) };
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

/** what grok reads back on the participant route: its own suggestions with the owner's decision and reason, for learning and dedupe */
export async function scoutView(pool: Pool, status?: SuggestionRow["status"]): Promise<{ items: Array<Pick<SuggestionRow, "id" | "url" | "title" | "needed_capability" | "status" | "decision_note" | "decided_at" | "created_at">> }> {
  const r = await pool.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE ($1::text IS NULL OR status = $1) ORDER BY s.created_at DESC LIMIT 500`, [status ?? null]);
  return { items: r.rows.map(shape).map((x) => ({ id: x.id, url: x.url, title: x.title, needed_capability: x.needed_capability, status: x.status, decision_note: x.decision_note, decided_at: x.decided_at, created_at: x.created_at })) };
}

// ----- scout runs -----
export const SCOUT_RUNS_PER_DAY = 24;
const isoTime = z.string().datetime({ offset: true });
export const scoutRunBody = z.object({
  started_at: isoTime, finished_at: isoTime.nullable(),
  status: z.enum(["succeeded", "failed"]).default("succeeded"), error: z.string().trim().min(1).max(500).nullable().default(null),
  queries: z.array(z.string().max(300)).max(100),
  posts_seen: z.number().int().min(0).max(1_000_000), candidates: z.number().int().min(0).max(1_000_000), kept: z.number().int().min(0).max(1_000_000),
  dropped: z.array(z.object({ url: z.string().max(2048), reason: z.string().max(300) }).strict()).max(500),
  suggestions: z.array(z.string().uuid()).max(50),
  next_run_at: isoTime.nullable().default(null),
}).strict().refine((b) => (b.status === "failed") === (b.error !== null), { message: "a failed run carries error, a succeeded one does not" })
  .refine((b) => !b.finished_at || Date.parse(b.finished_at) >= Date.parse(b.started_at), { message: "finished_at is before started_at" });
export type ScoutRun = { id: string; started_at: string; finished_at: string | null; status: "succeeded" | "failed"; error: string | null; queries: string[]; posts_seen: number; candidates: number; kept: number;
  dropped: Array<{ url: string; reason: string }>; suggestion_ids: string[]; next_run_at: string | null; recorded_at: string };
const RUN_COLS = "id, started_at, finished_at, status, error, queries, posts_seen, candidates, kept, dropped, suggestion_ids, next_run_at, recorded_at";
const iso = (d: unknown) => (d ? (d as Date).toISOString() : null);
const runShape = (r: Record<string, unknown>): ScoutRun => ({ ...(r as ScoutRun), started_at: iso(r.started_at)!, finished_at: iso(r.finished_at), next_run_at: iso(r.next_run_at), recorded_at: iso(r.recorded_at)! });

export async function submitScoutRun(pool: Pool, who: { participant: string; tokenId: string }, b: z.infer<typeof scoutRunBody>, now = new Date()): Promise<ScoutRun> {
  if (who.participant !== "grok") throw new SuggestionError("participant_not_allowed", 403, "only grok records scout runs");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('bounty_scout_runs'))");
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM bounty_scout_runs WHERE recorded_at > $1::timestamptz - interval '24 hours'", [now])).rows[0]!.n;
    if (n >= SCOUT_RUNS_PER_DAY) throw new SuggestionError("rate_limited", 429, `at most ${SCOUT_RUNS_PER_DAY} scout runs in any 24 hours`);
    const r = await client.query(`INSERT INTO bounty_scout_runs (started_at, finished_at, status, error, queries, posts_seen, candidates, kept, dropped, suggestion_ids, next_run_at, created_by, created_token, recorded_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING ${RUN_COLS}`,
      [b.started_at, b.finished_at, b.status, b.error, JSON.stringify(b.queries), b.posts_seen, b.candidates, b.kept, JSON.stringify(b.dropped), b.suggestions, b.next_run_at, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    return runShape(r.rows[0]);
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}
export async function scoutRuns(pool: Pool, limit = 30): Promise<ScoutRun[]> {
  return (await pool.query(`SELECT ${RUN_COLS} FROM bounty_scout_runs ORDER BY recorded_at DESC LIMIT $1`, [limit])).rows.map(runShape);
}
