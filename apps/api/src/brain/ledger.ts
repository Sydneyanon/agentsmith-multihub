import type { Pool, PoolClient } from "pg";

/**
 * The Brain's decision ledger (draft tables db/drafts/b2-decision-ledger; inactive where they are not installed).
 *
 * A decision is written BEFORE its action: what was observed, what was believed, the prediction (or why there is none), every option
 * considered with the reason it was selected or skipped, and the expected time, cost and information. The outcome is written AFTER:
 * what happened, actual time and cost, the evidence, whether the prediction held. The two are separate rows, and the database refuses an
 * outcome whose step started before its decision was stored, so an explanation written afterwards can never pass as a prediction.
 * Nothing here is back-filled: a decision made before the ledger existed has no row.
 */
type Db = Pick<Pool | PoolClient, "query">;
export type DecisionStage = "target_selection" | "engine_allocation" | "challenge" | "reproduction" | "adjudication_request" | "stop";
export interface Prediction { statement: string; basis: string; probability: number | null }
export interface DecisionOption { kind: "target" | "engine" | "specialist" | "hypothesis" | "action"; ref: string; selected: boolean; reason: string }
export interface DecisionInput {
  stage: DecisionStage; runId?: string | null; repository?: string | null; commit?: string | null; hypothesisId?: string | null;
  decidedBy: { kind: "policy" | "human"; id: string; policyVersion?: string };
  observed: Record<string, unknown>; believed: string;
  /** a prediction made now, or the reason none is made; never both, never neither */
  prediction: Prediction | { absent: string };
  expected: { seconds?: number | null; costUsd?: number | null; information?: string | null; basis: string };
  rationale: string; options: DecisionOption[];
}
export interface OutcomeInput { stepId?: string | null; whatHappened: string; actualSeconds?: number | null; actualCostUsd?: number | null; evidence?: Array<{ kind: string; id: string }>;
  predictionCorrect?: boolean | null; advanced?: boolean | null; explanation?: string | null }

const TABLES = ["brain_decisions", "brain_decision_options", "brain_decision_outcomes"];
export async function ledgerInstalled(db: Db): Promise<boolean> {
  return (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM unnest($1::text[]) t WHERE to_regclass('public.' || t) IS NOT NULL", [TABLES])).rows[0]!.n === TABLES.length;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s) || "(none)";

/** Stores a decision and its options in one transaction. Returns null where the ledger is not installed (nothing is recorded). */
export async function recordDecision(pool: Pool, d: DecisionInput): Promise<string | null> {
  if (!(await ledgerInstalled(pool))) return null;
  if (d.options.length === 0) throw new Error("a decision lists every option it considered: at least one");
  const p = "absent" in d.prediction ? null : d.prediction;
  if (p && p.probability !== null && !(p.probability >= 0 && p.probability <= 1)) throw new Error("a probability is between 0 and 1, or null when there is no calibrated estimate");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const id = (await c.query<{ id: string }>(`INSERT INTO brain_decisions (stage, workflow_run_id, repository, commit_sha, hypothesis_id, decided_by_kind, decided_by, policy_version, observed, believed, prediction, prediction_absent_reason,
        expected_seconds, expected_cost_usd, expected_information, expectation_basis, rationale) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11::jsonb,$12,$13,$14,$15,$16,$17) RETURNING id`,
      [d.stage, d.runId ?? null, d.repository ?? null, d.commit ?? null, d.hypothesisId ?? null, d.decidedBy.kind, d.decidedBy.id, d.decidedBy.policyVersion ?? null, JSON.stringify(d.observed), clip(d.believed, 2000),
        p ? JSON.stringify(p) : null, p ? null : clip((d.prediction as { absent: string }).absent, 500), d.expected.seconds ?? null, d.expected.costUsd ?? null, d.expected.information ? clip(d.expected.information, 1000) : null,
        clip(d.expected.basis, 500), clip(d.rationale, 2000)])).rows[0]!.id;
    let rank = 0;
    for (const o of d.options) await c.query("INSERT INTO brain_decision_options (decision_id, rank, kind, ref, selected, reason) VALUES ($1,$2,$3,$4,$5,$6)", [id, ++rank, o.kind, clip(o.ref, 500), o.selected, clip(o.reason, 1000)]);
    await c.query("COMMIT");
    return id;
  } catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
}

/** Stores what the action did. One per decision; the database refuses a second, and refuses a step that started before the decision. */
export async function recordOutcome(db: Db, decisionId: string | null, o: OutcomeInput): Promise<string | null> {
  if (!decisionId) return null;
  return (await db.query<{ id: string }>(`INSERT INTO brain_decision_outcomes (decision_id, kind, step_id, what_happened, actual_seconds, actual_cost_usd, evidence, prediction_correct, advanced_investigation, explanation)
      VALUES ($1,'action_result',$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING id`,
    [decisionId, o.stepId ?? null, clip(o.whatHappened, 2000), o.actualSeconds ?? null, o.actualCostUsd ?? null, JSON.stringify(o.evidence ?? []), o.predictionCorrect ?? null, o.advanced ?? null, o.explanation ? clip(o.explanation, 2000) : null])).rows[0]!.id;
}

/** The owner's verdict on a lead reaches every decision that concerned it: decisions about the lead itself and those that selected it as an option. */
export async function recordAdjudicatedOutcome(db: Db, leadId: string, label: string, what: string): Promise<number> {
  if (!(await ledgerInstalled(db))) return 0;
  return (await db.query(`INSERT INTO brain_decision_outcomes (decision_id, kind, what_happened, adjudicated_label)
      SELECT d.id, 'adjudicated_outcome', $3, $2 FROM brain_decisions d
       WHERE d.hypothesis_id = $1 OR EXISTS (SELECT 1 FROM brain_decision_options o WHERE o.decision_id = d.id AND o.kind = 'hypothesis' AND o.ref = $1::text AND o.selected)`, [leadId, label, clip(what, 2000)])).rowCount ?? 0;
}

/** The median duration of an engine's earlier successful steps, the only basis for an expected time. Null with fewer than three. */
export async function expectedSeconds(db: Db, stepKeys: string[]): Promise<{ seconds: number | null; basis: string }> {
  const r = (await db.query<{ n: number; s: string | null }>(`SELECT count(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM completed_at - started_at))::text AS s
      FROM workflow_steps WHERE step_key = ANY($1) AND status = 'succeeded' AND started_at IS NOT NULL AND completed_at IS NOT NULL`, [stepKeys])).rows[0]!;
  return r.n >= 3 && r.s !== null ? { seconds: Math.round(Number(r.s) * 10) / 10, basis: `median of ${r.n} earlier successful ${stepKeys.join("+")} step(s)` } : { seconds: null, basis: `no basis: ${r.n} earlier successful ${stepKeys.join("+")} step(s), three are needed` };
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
const shape = (d: Row, options: Row[], outcomes: Row[]) => ({
  id: d.id, at: iso(d.created_at), stage: d.stage, investigation_id: d.workflow_run_id, repository: d.repository, commit: d.commit_sha, lead_id: d.hypothesis_id,
  decided_by: d.decided_by, decided_by_kind: d.decided_by_kind, policy_version: d.policy_version,
  before: { observed: d.observed, believed: d.believed, prediction: d.prediction, prediction_absent_reason: d.prediction_absent_reason,
    expected: { seconds: d.expected_seconds === null ? null : Number(d.expected_seconds), cost_usd: d.expected_cost_usd === null ? null : Number(d.expected_cost_usd), information: d.expected_information, basis: d.expectation_basis },
    rationale: d.rationale, options: options.filter((o) => o.decision_id === d.id).map((o) => ({ rank: o.rank, kind: o.kind, ref: o.ref, selected: o.selected, reason: o.reason })) },
  after: outcomes.filter((o) => o.decision_id === d.id).map((o) => ({ at: iso(o.created_at), kind: o.kind, what_happened: o.what_happened, actual_seconds: o.actual_seconds === null ? null : Number(o.actual_seconds),
    actual_cost_usd: o.actual_cost_usd === null ? null : Number(o.actual_cost_usd), evidence: o.evidence, prediction_correct: o.prediction_correct, advanced_investigation: o.advanced_investigation, adjudicated_label: o.adjudicated_label, explanation: o.explanation })),
});
async function load(db: Db, where: string, params: unknown[], limit: number) {
  const ds = (await db.query<Row>(`SELECT * FROM brain_decisions d WHERE ${where} ORDER BY d.created_at DESC, d.id LIMIT ${limit}`, params)).rows;
  if (!ds.length) return [];
  const ids = ds.map((d) => d.id);
  const options = (await db.query<Row>("SELECT * FROM brain_decision_options WHERE decision_id = ANY($1::uuid[]) ORDER BY decision_id, rank", [ids])).rows;
  const outcomes = (await db.query<Row>("SELECT * FROM brain_decision_outcomes WHERE decision_id = ANY($1::uuid[]) ORDER BY created_at, id", [ids])).rows;
  return ds.map((d) => shape(d, options, outcomes));
}

/** The ledger records of one investigation, including those about one of its leads, oldest first. Empty where the ledger is not installed. */
export async function ledgerOfInvestigation(db: Db, runId: string, leadId?: string): Promise<ReturnType<typeof shape>[]> {
  if (!(await ledgerInstalled(db))) return [];
  return (await load(db, leadId
    ? "d.workflow_run_id = $1 AND (d.hypothesis_id IS NULL OR d.hypothesis_id = $2 OR EXISTS (SELECT 1 FROM brain_decision_options o WHERE o.decision_id = d.id AND o.kind = 'hypothesis' AND o.ref = $2::text))"
    : "d.workflow_run_id = $1", leadId ? [runId, leadId] : [runId], 200)).reverse();
}

/** Totals and the latest records, for the Brain overview. `installed: false` means nothing is being recorded. */
export async function ledgerSummary(db: Db): Promise<Record<string, unknown>> {
  if (!(await ledgerInstalled(db))) return { installed: false, decisions: 0, predictions_recorded: 0, predictions_graded: 0, predictions_correct: 0, by_stage: {}, recent: [],
    note: "The decision ledger is not installed: decisions are not being recorded before actions." };
  const t = (await db.query<Row>(`SELECT count(*)::int AS decisions, count(*) FILTER (WHERE prediction IS NOT NULL)::int AS predictions,
      (SELECT count(*)::int FROM brain_decision_outcomes WHERE kind = 'action_result') AS results,
      (SELECT count(*)::int FROM brain_decision_outcomes WHERE prediction_correct IS NOT NULL) AS graded,
      (SELECT count(*)::int FROM brain_decision_outcomes WHERE prediction_correct) AS correct,
      (SELECT count(*)::int FROM brain_decision_options WHERE NOT selected) AS skipped FROM brain_decisions`)).rows[0]!;
  const stages = Object.fromEntries((await db.query<Row>("SELECT stage, count(*)::int AS n FROM brain_decisions GROUP BY stage")).rows.map((r) => [r.stage, r.n]));
  return { installed: true, decisions: t.decisions, predictions_recorded: t.predictions, action_results: t.results, predictions_graded: t.graded, predictions_correct: t.correct, options_skipped: t.skipped, by_stage: stages,
    recent: await load(db, "true", [], 20),
    note: "Counts of stored records. A graded prediction is a yes/no expectation checked against what happened; it is not a calibrated probability, and no accuracy is claimed below a sample that supports one." };
}
