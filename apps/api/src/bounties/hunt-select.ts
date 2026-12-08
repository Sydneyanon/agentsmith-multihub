import type { Pool } from "pg";
import { SCORING_VERSION } from "./rank.js";
import { xFactsOf } from "./store.js";
import { BountyError } from "./types.js";

/**
 * The owner's "selected for hunting" tick (migration 0055, bounty_hunt_selections). Append-only history: every set or unset is a new
 * row with who and when; the latest row per programme is the current state. The hunting loop reads the selected programmes from the
 * owner route GET /v1/bounties/hunting.
 *
 * THE GUARD: `autoHuntAllowed` is the one server-side check every automatic selection rule must call (`autoSelectForHunting` does,
 * and the database refuses an automatic selection that skips it: bounty_hunt_selections_auto_guard). Nothing with trust 40 or below
 * is ever selected automatically, and nothing that needs a bond (money: always the owner's decision). Such a programme is hunted only
 * after the owner's tick, or after it is confirmed on an official page (its trust then rises above 40).
 * Trust is the programme's credibility under the current scoring version (bounty_scores): official listings score 75-100, an X entry
 * with an official link 65, the project's own confirmed account 60, unconfirmed 40, no official link 20.
 */
export const AUTO_HUNT_MIN_TRUST_EXCLUSIVE = 40;
export class HuntSelectError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "HuntSelectError"; } }

export type HuntFacts = { trust: number | null; bondRequired: boolean; bondText: string | null };
export function autoHuntAllowed(f: HuntFacts): { allowed: boolean; reason: string } {
  if (f.trust === null) return { allowed: false, reason: "its trust is not known yet: only the owner can select it" };
  if (f.trust <= AUTO_HUNT_MIN_TRUST_EXCLUSIVE) return { allowed: false, reason: `trust ${f.trust} is ${AUTO_HUNT_MIN_TRUST_EXCLUSIVE} or below: it needs the owner's tick or a confirmation on an official page` };
  if (f.bondRequired) return { allowed: false, reason: `it requires a bond${f.bondText ? ` (${f.bondText})` : ""}: putting up money is always the owner's decision` };
  return { allowed: true, reason: `trust ${f.trust} is above ${AUTO_HUNT_MIN_TRUST_EXCLUSIVE} and no bond is required` };
}

/** Trust and bond of a programme now: credibility of its current-version score; a bond from an X entry or a stated submission stake. */
export async function huntFacts(pool: Pick<Pool, "query">, programId: string): Promise<HuntFacts & { project: string }> {
  const p = (await pool.query<{ project_name: string; resolved: Record<string, { value?: unknown }>; credibility: string | null }>(
    `SELECT p.project_name, p.resolved, (SELECT s.components->'credibility'->>'score' FROM bounty_scores s WHERE s.program_id = p.id ORDER BY (s.scoring_version = $2) DESC, s.computed_at DESC LIMIT 1) AS credibility
       FROM bounty_programs p WHERE p.id = $1 AND p.merged_into IS NULL`, [programId, SCORING_VERSION])).rows[0];
  if (!p) throw new BountyError("not_found", "programme not found");
  const obs = await pool.query<{ fields: Record<string, unknown> }>("SELECT fields FROM bounty_observations WHERE program_id = $1 AND source_key = 'x-scout' ORDER BY last_observed_at DESC", [programId]);
  const xs = obs.rows.map((o) => xFactsOf(o.fields)).filter((x) => x !== null);
  const bonded = xs.find((x) => x!.bondRequired) ?? null;
  const fee = p.resolved?.submissionFee?.value as { amount?: number } | undefined;
  const feeBond = !!fee && typeof fee.amount === "number" && fee.amount > 0;
  return { project: p.project_name, trust: p.credibility === null ? null : Number(p.credibility), bondRequired: !!bonded || feeBond,
    bondText: bonded?.bondText ?? (feeBond ? `submission fee or stake of ${fee!.amount}` : null) };
}

export type Selection = { program_id: string; selected: boolean; decided_by: string; decided_at: string; note: string | null; trust_score: number | null; bond_required: boolean; bond_acknowledged: boolean };
const SEL = "program_id, selected, decided_by, decided_at, note, trust_score, bond_required, bond_acknowledged";
const selShape = (r: Record<string, unknown>): Selection => ({ ...(r as Selection), decided_at: (r.decided_at as Date).toISOString(), trust_score: r.trust_score === null ? null : Number(r.trust_score) });

async function record(pool: Pool, programId: string, by: string, selected: boolean, note: string | null, bondAcknowledged: boolean, f: HuntFacts, now: Date): Promise<Selection> {
  const r = await pool.query(`INSERT INTO bounty_hunt_selections (program_id, selected, decided_by, decided_at, note, trust_score, bond_required, bond_acknowledged) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${SEL}`,
    [programId, selected, by, now, note, f.trust, f.bondRequired, bondAcknowledged]);
  return selShape(r.rows[0]);
}

/** OWNER: tick or untick. Selecting a programme that needs a bond requires bond_acknowledged (the bond is the owner's decision). */
export async function setHuntSelection(pool: Pool, programId: string, input: { selected: boolean; note: string | null; bondAcknowledged: boolean }, now = new Date()): Promise<Selection & { project: string }> {
  const f = await huntFacts(pool, programId);
  if (input.selected && f.bondRequired && !input.bondAcknowledged) throw new HuntSelectError("bond_decision_required", 409, `this bounty requires a bond${f.bondText ? ` (${f.bondText})` : ""}: confirm that putting it up is your decision`);
  return { ...(await record(pool, programId, "operator", input.selected, input.note, input.selected && f.bondRequired && input.bondAcknowledged, f, now)), project: f.project };
}

/** For any FUTURE automatic selection rule: refused unless autoHuntAllowed says yes (and the database checks it again). */
export async function autoSelectForHunting(pool: Pool, programId: string, rule: string, now = new Date()): Promise<Selection> {
  if (!/^[a-z0-9-]{1,60}$/.test(rule)) throw new HuntSelectError("invalid_rule", 400, "a rule name is lower-case letters, digits and dashes");
  const f = await huntFacts(pool, programId);
  const g = autoHuntAllowed(f);
  if (!g.allowed) throw new HuntSelectError("auto_select_refused", 409, `not selected automatically: ${g.reason}`);
  return record(pool, programId, `auto:${rule}`, true, null, false, f, now);
}

/** What is selected for hunting now (latest row per programme is a selection), newest first, plus the last 100 changes. */
export async function huntingList(pool: Pool): Promise<{ items: Array<Record<string, unknown>>; history: Array<Selection & { project: string }> }> {
  const items = (await pool.query(`
    WITH cur AS (SELECT DISTINCT ON (program_id) ${SEL} FROM bounty_hunt_selections ORDER BY program_id, decided_at DESC, id DESC)
    SELECT cur.*, p.project_name AS project, p.canonical_key, p.resolved->'officialUrl'->>'value' AS official_url, p.status, p.verification,
           (SELECT s.priority FROM bounty_scores s WHERE s.program_id = p.id AND s.scoring_version = $1) AS priority,
           (SELECT s.components->'profit'->>'value' FROM bounty_scores s WHERE s.program_id = p.id AND s.scoring_version = $1) AS expected_profit_usd,
           (SELECT s.components->'credibility'->>'score' FROM bounty_scores s WHERE s.program_id = p.id AND s.scoring_version = $1) AS trust_now
      FROM cur JOIN bounty_programs p ON p.id = cur.program_id WHERE cur.selected AND p.merged_into IS NULL ORDER BY cur.decided_at DESC`, [SCORING_VERSION])).rows;
  const history = (await pool.query(`SELECT ${SEL.split(", ").map((c) => `h.${c}`).join(", ")}, p.project_name AS project FROM bounty_hunt_selections h JOIN bounty_programs p ON p.id = h.program_id ORDER BY h.decided_at DESC, h.id DESC LIMIT 100`)).rows;
  return {
    items: items.map((r) => ({ ...selShape(r), project: r.project, key: r.canonical_key, official_url: r.official_url, status: r.status, verification: r.verification,
      priority: r.priority === null ? null : Number(r.priority), expected_profit_usd: r.expected_profit_usd === null ? null : Number(r.expected_profit_usd), trust_now: r.trust_now === null ? null : Number(r.trust_now) })),
    history: history.map((r) => ({ ...selShape(r), project: r.project as string })),
  };
}
