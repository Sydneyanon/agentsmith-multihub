import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { CAPABILITIES } from "../engine/capabilities.js";
import { normaliseUrl } from "./canonical.js";
import { randomUUID } from "node:crypto";
import { amountsIn, parseTierText } from "./money.js";
import { recomputeProgram, upsertObservation } from "./store.js";
import { BountyError, emptyOpportunity } from "./types.js";
import { computeTrust, isSocialUrl, posterHandle, sameOfficialLink, xEntryOpportunity, type TrustLevel, type XEntryRow } from "./x-feed.js";

/**
 * Bounty entries from Grok's X scout (migration 0053, X feed since 0055).
 *
 * - submitSuggestion: called only by the council participant route, for grok only. Since 0055 an entry goes STRAIGHT into the normal
 *   intake: one row (status 'listed', source 'x-scout'), an observation of source x-scout (upsertObservation + recomputeProgram, as a
 *   collected listing), and a "seen on X" note. Its trust is computed from what Grok states (x-feed.ts). One row per normalised
 *   official link; an entry without an official link is deduplicated on its source post and title. Several entries may share one
 *   source post. An official link that matches a programme the collectors already hold (platform key or the same normalised link)
 *   makes no new programme: the entry is recorded on it and the "seen on X" note refreshes it. At most SUGGESTIONS_PER_DAY in any
 *   24 hours. It NEVER fetches a URL: URLs are parsed as text.
 * - decideSuggestion: owner only. 0053 rows still waiting ('suggested') can be approved (normal intake) or rejected; a 'listed' entry
 *   can be dismissed (kept; its programme leaves the list when no other source knows it). A decision is final.
 * - submitScoutRun / scoutRuns: the scout's run log (grok only, SCOUT_RUNS_PER_DAY), shown on the hub's Scout panel.
 * - coverage / capabilityGaps: needed_capability against the engine inventory (active CAPABILITIES), computed when read. A gap with
 *   at least GAP_COUNT suggestions, or one at GAP_REWARD_USD or more, is "proposal due": the Brain's loop proposal (LX ledger) is a
 *   committed change a Claude session writes from this evidence; this module writes nothing outside the bounty intake tables.
 * Nothing here starts research, touches autopilot or research_mode, or hunts a target (hunting needs the owner's tick, hunt-select.ts).
 */
export const SUGGESTIONS_PER_DAY = 50;
export const GAP_COUNT = 3;
export const GAP_REWARD_USD = 50_000;
export const SOURCE_KEY = "x-scout";

/** a URL as text only: http(s), no credentials, at most 2048 characters. Parsed, never requested. */
const textUrl = z.string().trim().min(1).max(2048).refine((s) => {
  try { const u = new URL(s); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && !!u.hostname; } catch { return false; }
}, { message: "an http(s) URL without credentials" });
const tag = z.string().trim().min(1).max(60);
export const suggestionBody = z.object({
  title: z.string().trim().min(1).max(300),
  /** the OFFICIAL link (the project's own page: docs, SECURITY.md, platform listing); null when there is none (then: unverified) */
  url: textUrl.nullable(),
  source_url: textUrl,
  platform: z.string().trim().min(1).max(120),
  max_reward_text: z.string().trim().max(200),
  scope_summary: z.string().trim().max(4000),
  code_url: textUrl.nullable(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, "YYYY-MM-DD or an ISO date-time").nullable(),
  kind: z.enum(["contract", "web", "other"]),
  needed_capability: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "a slug such as solidity-reentrancy, rust-anchor or web-api-auth"),
  // 0055 (X feed); all optional, so a 0053-shaped body still works
  official_link_kind: z.enum(["platform_listing", "security_policy", "project_docs", "project_site", "programme_page"]).nullable().default(null),
  // the link itself, as text. true / false are also accepted (the scout's brief said true/false): true means "the link in url is not
  // confirmed", so url is moved here and the entry has no official link; false means nothing unverified.
  unverified_link: z.union([z.boolean(), z.string().trim().min(1).max(2048)]).nullable().default(null),
  poster_handle: z.string().trim().regex(/^@?[A-Za-z0-9_]{1,30}$/, "an X handle").nullable().default(null),
  poster_is_project: z.boolean().default(false),
  project_account_evidence_url: textUrl.nullable().default(null),
  payout_model: z.enum(["platform_managed", "self_hosted"]).nullable().default(null),
  bond_required: z.boolean().default(false),
  bond_text: z.string().trim().min(1).max(300).nullable().default(null),
  reward_pool_text: z.string().trim().max(200).nullable().default(null),
  code_tags: z.array(tag).max(20).default([]),
  chains: z.array(tag).max(20).default([]),
}).strict()
  .refine((b) => !b.url || !isSocialUrl(b.url), { message: "an X post is not an official page: give the project's own page as url, or null", path: ["url"] })
  .refine((b) => !b.project_account_evidence_url || !isSocialUrl(b.project_account_evidence_url), { message: "the evidence must be a page on the project's own website or docs, not on X", path: ["project_account_evidence_url"] })
  .refine((b) => !b.bond_required || !!b.bond_text, { message: "say what the bond is (bond_text) when bond_required is true", path: ["bond_text"] })
  .refine((b) => !b.official_link_kind || !!b.url, { message: "official_link_kind needs an official link (url)", path: ["official_link_kind"] })
  .transform((b) => typeof b.unverified_link !== "boolean" ? { ...b, unverified_link: b.unverified_link }
    : b.unverified_link && b.url ? { ...b, unverified_link: b.url as string | null, url: null, official_link_kind: null } : { ...b, unverified_link: null as string | null });
export type SuggestionBody = z.infer<typeof suggestionBody>;

export type SuggestionStatus = "suggested" | "approved" | "rejected" | "listed" | "dismissed";
export type SuggestionRow = { id: string; title: string; url: string | null; source_url: string; platform: string; max_reward_text: string; scope_summary: string; code_url: string | null;
  deadline: string | null; kind: "contract" | "web" | "other"; needed_capability: string; source: string; created_by: string; created_at: string; status: SuggestionStatus;
  decided_by: string | null; decided_at: string | null; decision_note: string | null; program_id: string | null;
  // 0055
  official_link_kind: string | null; unverified_link: string | null; poster_handle: string | null; poster_is_project: boolean; project_account_evidence_url: string | null;
  trust_level: TrustLevel | null; trust_score: number | null; trust_basis: string | null; payout_model: "platform_managed" | "self_hosted" | null; bond_required: boolean; bond_text: string | null;
  reward_pool_text: string | null; code_tags: string[]; chains: string[]; match_basis: string | null };
const COLS = `s.id, title, url, source_url, platform, max_reward_text, scope_summary, code_url, to_char(deadline, 'YYYY-MM-DD') AS deadline, kind, needed_capability, source, created_by,
  s.created_at, status, decided_by, decided_at, decision_note, program_id, official_link_kind, unverified_link, poster_handle, poster_is_project, project_account_evidence_url,
  trust_level, trust_score, trust_basis, payout_model, bond_required, bond_text, reward_pool_text, code_tags, chains, match_basis`;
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
  proposal_due: boolean; due_reason: string | null; evidence: Array<{ id: string; title: string; url: string | null; source_url: string; max_reward_text: string; status: string; created_at: string }> };
/** capability gaps over suggestions not rejected, by capability, heaviest (reward, then count) first */
export function capabilityGaps(rows: SuggestionRow[], capabilities = CAPABILITIES): Gap[] {
  const by = new Map<string, Gap>();
  for (const r of rows) {
    if (r.status === "rejected" || r.status === "dismissed") continue;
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

/** grok's submission (the route checks the participant). Returns the stored entry, or the existing one for an entry already posted. */
export async function submitSuggestion(pool: Pool, who: { participant: string; tokenId: string }, body: SuggestionBody, now = new Date()): Promise<{ created: boolean; suggestion: SuggestionRow & { coverage: Coverage };
  programme: { id: string; matched_existing: boolean; match_basis: string } | null }> {
  if (who.participant !== "grok") throw new SuggestionError("participant_not_allowed", 403, "only grok submits bounty suggestions");
  const key = body.url ? normaliseUrl(body.url) : null; if (body.url && !key) throw new SuggestionError("invalid_url", 400, "url is not an http(s) URL");
  const deadline = body.deadline ? body.deadline.slice(0, 10) : null;
  const handle = posterHandle(body.poster_handle, body.source_url);
  const client = await pool.connect();
  const out = (row: Record<string, unknown>, created: boolean, programme: { id: string; matched_existing: boolean; match_basis: string } | null) => { const s = shape(row); return { created, suggestion: { ...s, coverage: coverage(s.needed_capability) }, programme }; };
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('bounty_suggestions'))"); // the count and the insert are one step
    const existing = key ? await client.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE url_key = $1`, [key])
      : await client.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE url_key IS NULL AND lower(source_url) = lower($1) AND lower(title) = lower($2)`, [body.source_url, body.title]);
    if (existing.rows[0]) {
      // the same entry again: nothing new is stored, but a new post about a programme on the list refreshes it ("seen on X")
      const e = existing.rows[0] as { id: string; program_id: string | null; source_url: string; status: string };
      if (e.program_id && e.status !== "dismissed" && normaliseUrl(e.source_url) !== normaliseUrl(body.source_url)) {
        const seen = await client.query("SELECT 1 FROM bounty_x_sightings WHERE program_id = $1 AND lower(source_url) = lower($2)", [e.program_id, body.source_url]);
        if (!seen.rowCount) {
          await client.query("INSERT INTO bounty_x_sightings (program_id, suggestion_id, source_url, matched_existing, seen_at) VALUES ($1, $2, $3, true, $4)", [e.program_id, e.id, body.source_url, now]);
          await recomputeProgram(client, e.program_id, now, { sourceKey: SOURCE_KEY });
        }
      }
      await client.query("COMMIT");
      return out(existing.rows[0], false, e.program_id ? { id: e.program_id, matched_existing: true, match_basis: "source_ref" } : null);
    }
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM bounty_suggestions WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= SUGGESTIONS_PER_DAY) throw new SuggestionError("rate_limited", 429, `at most ${SUGGESTIONS_PER_DAY} suggestions in any 24 hours`);
    const trust = computeTrust({ url: body.url, official_link_kind: body.official_link_kind, poster_is_project: body.poster_is_project, project_account_evidence_url: body.project_account_evidence_url, handle });
    const id = randomUUID();
    const row: XEntryRow = { id, title: body.title, url: body.url, source_url: body.source_url, platform: body.platform, max_reward_text: body.max_reward_text, scope_summary: body.scope_summary, code_url: body.code_url,
      deadline, kind: body.kind, official_link_kind: body.official_link_kind, unverified_link: body.unverified_link, poster_handle: handle, trust_level: trust.level, trust_score: trust.score, trust_basis: trust.why,
      payout_model: body.payout_model, bond_required: body.bond_required, bond_text: body.bond_text, reward_pool_text: body.reward_pool_text || null, code_tags: body.code_tags, chains: body.chains };
    // duplicates: an official link the collectors already hold (a platform key matches inside upsertObservation; the same normalised
    // link matches here), so no new programme is made
    let officialLinkMatch: string | null = null;
    if (body.url) {
      const host = new URL(body.url).hostname.toLowerCase().replace(/^www\./, "");
      const c = await client.query<{ id: string; url: string | null; first_seen_at: Date }>(
        "SELECT id, resolved->'officialUrl'->>'value' AS url, first_seen_at FROM bounty_programs WHERE merged_into IS NULL AND position($1 in lower(coalesce(resolved->'officialUrl'->>'value', ''))) > 0", [host]);
      officialLinkMatch = sameOfficialLink(c.rows, body.url);
    }
    const u = await upsertObservation(client, { sourceKey: SOURCE_KEY, item: xEntryOpportunity(row), extractionMethod: "x-scout entry, entered directly (nothing fetched)", sourceUrl: body.source_url, now, officialLinkMatch });
    const ins = await client.query(`INSERT INTO bounty_suggestions (id, title, url, url_key, source_url, platform, max_reward_text, scope_summary, code_url, deadline, kind, needed_capability, created_by, created_token, created_at,
        status, program_id, official_link_kind, unverified_link, poster_handle, poster_is_project, project_account_evidence_url, trust_level, trust_score, trust_basis, payout_model, bond_required, bond_text,
        reward_pool_text, code_tags, chains, match_basis)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'listed',$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31) RETURNING ${COLS.replace(/\bs\./g, "")}`,
      [id, body.title, body.url, key, body.source_url, body.platform, body.max_reward_text, body.scope_summary, body.code_url, deadline, body.kind, body.needed_capability, who.participant, who.tokenId, now,
        u.programId, body.official_link_kind, body.unverified_link, handle, body.poster_is_project, body.project_account_evidence_url, trust.level, trust.score, trust.why, body.payout_model, body.bond_required, body.bond_text,
        row.reward_pool_text, body.code_tags, body.chains, u.matchBasis]);
    const matchedExisting = u.outcome !== "added";
    await client.query("INSERT INTO bounty_x_sightings (program_id, suggestion_id, source_url, matched_existing, seen_at) VALUES ($1, $2, $3, $4, $5)", [u.programId, id, body.source_url, matchedExisting, now]);
    await recomputeProgram(client, u.programId, now, { sourceKey: SOURCE_KEY });
    await client.query("COMMIT");
    return out(ins.rows[0], true, { id: u.programId, matched_existing: matchedExisting, match_basis: u.matchBasis });
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

/** what happened after the decision: an approval is in the intake until research is linked to its programme */
export type NextStep = "none" | "in the intake" | "research started";
export async function listSuggestions(pool: Pool, status?: SuggestionStatus): Promise<{ items: Array<SuggestionRow & { coverage: Coverage; next: NextStep }>; gaps: Gap[]; rules: Record<string, unknown> }> {
  const rows = (await pool.query(`SELECT ${COLS}, (SELECT count(*)::int FROM bounty_research_links l WHERE l.bounty_program_id = s.program_id) AS research
    FROM bounty_suggestions s ORDER BY created_at DESC`)).rows as Array<Record<string, unknown> & { research: number }>;
  const all = rows.map((r) => ({ ...shape(r), research: r.research }));
  const next = (r: SuggestionRow & { research: number }): NextStep => r.status !== "approved" && r.status !== "listed" ? "none" : r.research > 0 ? "research started" : "in the intake";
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

export async function decideSuggestion(pool: Pool, id: string, decision: "approve" | "reject" | "dismiss", by: string, note: string | null, now = new Date()): Promise<SuggestionRow & { coverage: Coverage }> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query(`SELECT ${COLS} FROM bounty_suggestions s WHERE s.id = $1 FOR UPDATE`, [id]);
    if (!cur.rows[0]) throw new BountyError("not_found", "suggestion not found");
    const s = shape(cur.rows[0]);
    if (decision === "dismiss") {
      // a listed entry (0055): kept, marked dismissed; its programme leaves the list only when no other source (and no other X entry still
      // listed) knows it, so dismissing a post about an Immunefi programme never hides the Immunefi programme
      if (s.status !== "listed") throw new BountyError("invalid_state", s.status === "suggested" ? "this suggestion is waiting for approval: approve or reject it" : `suggestion is already ${s.status}`);
      const d = await client.query(`UPDATE bounty_suggestions SET status = 'dismissed', decided_by = $2, decided_at = $3, decision_note = $4 WHERE id = $1 RETURNING ${COLS.replace(/\bs\./g, "")}`, [id, by, now, note]);
      const others = await client.query(`SELECT 1 FROM bounty_observations o WHERE o.program_id = $1 AND NOT (o.source_key = 'x-scout' AND EXISTS (
          SELECT 1 FROM bounty_suggestions x WHERE 'x-scout:' || x.id::text = o.source_ref AND x.status IN ('dismissed', 'rejected'))) LIMIT 1`, [s.program_id]);
      if (!others.rowCount) await client.query("UPDATE bounty_programs SET dismissed_at = $2, dismissed_by = 'operator', dismissed_note = $3 WHERE id = $1 AND dismissed_at IS NULL", [s.program_id, now, note]);
      await client.query("COMMIT");
      const r = shape(d.rows[0]); return { ...r, coverage: coverage(r.needed_capability) };
    }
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
export async function scoutView(pool: Pool, status?: SuggestionStatus): Promise<{ items: Array<Pick<SuggestionRow, "id" | "url" | "title" | "needed_capability" | "status" | "decision_note" | "decided_at" | "created_at">> }> {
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
