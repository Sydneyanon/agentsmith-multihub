/**
 * The Brain's own hypotheses. They are generated from the stored shared protocol model of a target (what the target is), not from
 * engine alerts (what an engine said about it). Every one is a question with a way to answer it. None is a lead, a finding or a
 * discovery: nothing here writes to the hypotheses table, and nothing here is counted anywhere as a result.
 *
 * Rules are fixed and versioned. There is no learned part, and no confidence number: no rule has a measured precision.
 */
import type { Pool } from "pg";
import { readSharedModelOfRun, type SharedProtocolModel } from "../analysis/solidity/shared-model.js";
import { readStateConditionsOfRun } from "../analysis/solidity/state-conditions.js";
import { compareWithEngines } from "./experiment.js";
import { generateStateHypotheses, STATE_HYPOTHESIS_RULES, STATE_RULES_VERSION } from "./hypothesize-state.js";
import { ledgerInstalled } from "./ledger.js";

export const HYPOTHESIS_RULES_VERSION = "brain-hypotheses/1";
export const HYPOTHESIS_RULES = [{
  id: "H1-open-writer-unlocks-guard",
  question: "Can anyone change the variable an access check reads, and so pass the check?",
  reads: ["state.variables[].writers", "state.variables[].roles", "actors_permissions.functions[].guards[].reads"],
  measured_precision: "NOT MEASURED",
}] as const;

type Span = { file: string; line_start: number; line_end: number };
export interface BrainHypothesis {
  id: string; rule: string; status: "untested";
  claim: string;
  target: { contract: string; function: string; unlocked_by: string; variable: string };
  mechanism: string[];
  preconditions: string[];
  expected_impact: string;
  supporting_evidence: Array<{ fact: string; at: Span[] }>;
  alternative_explanations: string[];
  disproved_by: string[];
  proposed_experiment: { kind: "two_step_execution" | "state_sequence_execution"; steps: string[]; runnable_here: boolean; why_not: string | null };
  expected_cost: string; expected_value: string;
  confidence: { value: "NOT CALIBRATED"; justification: string };
  prediction: { statement: string; probability: null; basis: string };
  engine_leads_on_these_functions: string[] | "NOT CHECKED";
}
export interface GeneratedHypotheses { version: string; hypotheses: BrainHypothesis[]; considered: { variables: number; openly_written: number; with_authority_role: number; guarded_functions_reading_one: number }; not_generated: string[] }

const contractOf = (fn: string) => fn.split(".")[0] ?? "";
const short = (fn: string) => fn.slice(fn.indexOf(".") + 1);

/** Pure: the same model always gives the same hypotheses, in the same order. */
export function generateHypotheses(doc: SharedProtocolModel): GeneratedHypotheses {
  const s = doc.sections; const out: BrainHypothesis[] = []; const not: string[] = [];
  const considered = { variables: 0, openly_written: 0, with_authority_role: 0, guarded_functions_reading_one: 0 };
  if (s.state.status !== "computed" || s.actors_permissions.status !== "computed") {
    return { version: HYPOTHESIS_RULES_VERSION, hypotheses: [], considered, not_generated: ["the model's state or permissions section was not computed for this target, so there is nothing to reason from"] };
  }
  const variables = s.state.variables ?? []; const functions = s.actors_permissions.functions ?? [];
  const nameCount = new Map<string, number>(); for (const v of variables) nameCount.set(v.variable, (nameCount.get(v.variable) ?? 0) + 1);
  considered.variables = variables.length;
  for (const v of [...variables].sort((a, b) => `${a.component}.${a.variable}`.localeCompare(`${b.component}.${b.variable}`))) {
    const open = v.writers.filter((w) => w.entry_point && !w.caller_guarded);
    if (open.length === 0) continue;
    considered.openly_written++;
    const authority = v.roles.filter((r) => r.startsWith("authority"));
    if (authority.length === 0) continue; // a ledger anyone may write to (a balance, an allowance) is the normal case, not a question
    considered.with_authority_role++;
    // a guard names the variable it reads without its contract: matched within the contract, or anywhere when the name is unique
    const gated = functions.filter((f) => f.entry_point && f.caller_guarded && f.guards.some((g) => g.side === "caller-side" && g.reads.includes(v.variable))
      && (contractOf(f.function) === v.component || nameCount.get(v.variable) === 1)).sort((a, b) => a.function.localeCompare(b.function));
    for (const g of gated) {
      considered.guarded_functions_reading_one++;
      const writers = open.filter((w) => w.function !== g.function);
      if (writers.length === 0) { not.push(`${g.function}: the only open writer of ${v.variable} is the guarded function itself`); continue; }
      const w = writers.sort((a, b) => a.function.localeCompare(b.function))[0]!;
      const guard = g.guards.find((x) => x.side === "caller-side" && x.reads.includes(v.variable))!;
      const wFact = functions.find((f) => f.function === w.function);
      out.push({
        id: `${HYPOTHESIS_RULES[0].id}:${g.function}<-${w.function}:${v.variable}`, rule: HYPOTHESIS_RULES[0].id, status: "untested",
        claim: `Any account may be able to pass the access check of ${g.function} by first calling ${w.function}.`,
        target: { contract: contractOf(g.function), function: g.function, unlocked_by: w.function, variable: `${v.component}.${v.variable}` },
        mechanism: [
          `${short(w.function)} can be called by anyone and writes ${v.variable}.`,
          `The access check of ${short(g.function)} reads ${v.variable}.`,
          `If the value ${short(w.function)} writes is one the check accepts for the caller, the caller has let itself in.`],
        preconditions: [
          `${short(w.function)} has no other condition (a payment, a time window, a one-time initialiser flag) that stops an arbitrary caller. The model records only that it has no check on the caller.`,
          `The value written by ${short(w.function)} is the one the check in ${short(g.function)} compares against the caller. The model records that both touch ${v.variable}, not which key or value.`],
        expected_impact: `Whatever ${short(g.function)} is restricted for. NOT ASSESSED: the model does not say what the function is worth to an attacker.`,
        supporting_evidence: [
          { fact: `${v.component}.${v.variable} is treated as ${authority[0]}`, at: v.at ?? [] },
          { fact: `${w.function} writes it, is externally callable and has no check on the caller`, at: wFact?.at ?? [] },
          { fact: `${g.function} is guarded by a reverting check that reads it`, at: guard.at ? [guard.at] : [] }],
        alternative_explanations: [
          "Open enrolment by design: anyone is meant to be able to register, and the guarded function is meant for anyone who has.",
          `${short(w.function)} writes only the caller's own entry and the check reads a different one (another key, or a value the caller cannot choose).`,
          `${short(w.function)} is an initialiser that can run once and already has, on the deployed contract.`],
        disproved_by: [
          `After an unprivileged account calls ${short(w.function)}, its call to ${short(g.function)} still reverts at the access check.`,
          `${short(w.function)} reverts for an unprivileged account on the deployed state.`],
        proposed_experiment: { kind: "two_step_execution", steps: [
          `Deploy ${contractOf(g.function)} with a separate deployer.`,
          `Control: an unprivileged account calls ${short(g.function)}; it must revert. If it does not, this hypothesis does not apply (the function is simply open).`,
          `The same account calls ${short(w.function)}, then ${short(g.function)} again.`,
          "Supported if the second call passes the access check. Rejected if it reverts there."],
          runnable_here: false, why_not: "No approved execution oracle runs a two-call sequence: the frozen access-control template tests one call. A new oracle is an owner decision (OD-1)." },
        expected_cost: "NOT ESTIMATED: no execution of this kind has been timed.", expected_value: "Settles the question either way for this function. NOT ESTIMATED in any unit.",
        confidence: { value: "NOT CALIBRATED", justification: "The rule has never been scored against known answers, so it has no measured precision. The two preconditions above are not checked by the model." },
        prediction: { statement: `An unprivileged account that calls ${short(w.function)} then passes the access check of ${short(g.function)}.`, probability: null, basis: `${HYPOTHESIS_RULES_VERSION} ${HYPOTHESIS_RULES[0].id}; no calibrated predictor exists` },
        engine_leads_on_these_functions: "NOT CHECKED",
      });
    }
  }
  return { version: HYPOTHESIS_RULES_VERSION, hypotheses: out, considered, not_generated: not };
}

type Row = Record<string, unknown>;
/** The Brain's hypotheses for one stored investigation, with the engines that already raised a lead on either function. Read-only. */
export async function hypothesesOfRun(pool: Pool, runId: string): Promise<Row> {
  const read = await readSharedModelOfRun(pool, runId);
  if (!read.available) return { run_id: runId, available: false, reason: read.reason, version: HYPOTHESIS_RULES_VERSION, hypotheses: [] };
  const g = generateHypotheses(read.doc);
  // rule H2 reads the schema 2 extension; a run analysed before schema 2 has none, which is stated, not treated as "nothing to ask"
  const x = await readStateConditionsOfRun(pool, runId);
  const st = x.available ? generateStateHypotheses(read.doc, x.doc, read.sha256) : null;
  const state = x.available ? { available: true, version: STATE_RULES_VERSION, sha256: x.sha256, considered: st!.considered, not_generated: st!.not_generated, counts: x.doc.sections.state_conditions.counts }
    : { available: false, version: STATE_RULES_VERSION, reason: x.reason };
  const leads = (await pool.query<{ generator_id: string; contract: string | null; fn: string | null }>(
    `SELECT h.generator_id, k->'anchor'->>'contract' AS contract, split_part(k->'anchor'->>'function', '(', 1) AS fn
       FROM workflow_steps s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.output->'lead_keys') = 'array' THEN s.output->'lead_keys' ELSE '[]'::jsonb END) k
       JOIN hypotheses h ON h.id::text = k->>'hypothesis_id' AND h.workflow_run_id = s.workflow_run_id
      WHERE s.workflow_run_id = $1 AND s.status = 'succeeded' AND k->'anchor'->>'function' IS NOT NULL`, [runId])).rows;
  const on = (fn: string) => leads.filter((l) => l.contract === contractOf(fn) && l.fn === short(fn).split("(")[0]).map((l) => l.generator_id);
  // what the decision ledger holds for each: the prediction stored before an experiment and the result stored after. Absent tables: nothing.
  const tested = new Map<string, { predicted_at: string; result: string | null; result_at: string | null; prediction_correct: boolean | null }>();
  if (await ledgerInstalled(pool)) for (const r of (await pool.query<{ h: string; at: Date; what: string | null; oat: Date | null; ok: boolean | null }>(
    `SELECT d.observed->>'brain_hypothesis' AS h, d.created_at AS at, o.what_happened AS what, o.created_at AS oat, o.prediction_correct AS ok
       FROM brain_decisions d LEFT JOIN brain_decision_outcomes o ON o.decision_id = d.id AND o.kind = 'action_result'
      WHERE d.workflow_run_id = $1 AND d.observed ? 'brain_hypothesis' ORDER BY d.created_at`, [runId])).rows)
    tested.set(r.h, { predicted_at: new Date(r.at).toISOString(), result: r.what, result_at: r.oat ? new Date(r.oat).toISOString() : null, prediction_correct: r.ok });
  const hypotheses = [...g.hypotheses, ...(st?.hypotheses ?? [])].map((h) => ({ ...h, engine_leads_on_these_functions: [...new Set([...on(h.target.function), ...on(h.target.unlocked_by)])].sort(),
    engine_leads_by_function: { first: [...new Set(on(h.target.unlocked_by))].sort(), guarded: [...new Set(on(h.target.function))].sort() }, experiment: tested.get(h.id) ?? null }));
  const leadFns = [...new Set(leads.filter((l) => l.contract && l.fn).map((l) => `${l.contract}.${l.fn}`))];
  const outcomes = hypotheses.filter((h) => h.experiment?.result).map((h) => ({ hypothesis: h.id, outcome: /: (supported|not_supported|not_applicable|abstained|tool_failed|nondeterministic) \(/.exec(h.experiment!.result!)?.[1] ?? "unreadable" }));
  return { run_id: runId, available: true, model_sha256: read.sha256, ...g, hypotheses, state,
    not_raised_by_any_engine: hypotheses.filter((h) => h.engine_leads_on_these_functions.length === 0).length,
    comparison: compareWithEngines(hypotheses, leadFns, outcomes) };
}

/** For the Brain view: the most recent investigations that have a stored model, and what the Brain asks about each. */
export async function brainHypotheses(pool: Pool, limit = 5): Promise<Row> {
  const runs = (await pool.query<{ id: string; at: Date | null }>(
    `SELECT workflow_run_id AS id, max(completed_at) AS at FROM workflow_steps WHERE step_key = 'analyze_structure' AND status = 'succeeded' AND output->>'shared_model_sha256' IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC NULLS LAST LIMIT $1`, [limit])).rows;
  const investigations: Row[] = [];
  for (const r of runs) {
    try { investigations.push({ ...(await hypothesesOfRun(pool, r.id)), analysed_at: r.at ? new Date(r.at).toISOString() : null }); }
    catch (e) { investigations.push({ run_id: r.id, available: false, reason: `the stored model could not be read: ${(e as Error).message}`, hypotheses: [] }); }
  }
  const all = investigations.flatMap((i) => i["hypotheses"] as BrainHypothesis[]);
  const tested = (all as Array<BrainHypothesis & { experiment?: { result: string | null } | null }>).filter((h) => h.experiment?.result).length;
  return { version: HYPOTHESIS_RULES_VERSION, state_version: STATE_RULES_VERSION, rules: [...HYPOTHESIS_RULES, ...STATE_HYPOTHESIS_RULES], investigations_read: investigations.length, generated: all.length, tested, counted_as_discoveries: 0, stored_as_leads: 0, investigations,
    note: `These are the Brain's own questions about a target, worked out from the stored model of its code. They are not leads and not findings. ${tested === 0 ? "None has been tested: no approved way to run a two-call test exists yet." : "A tested question carries a measurement from a local experiment, which is not an approved reproduction and not a verdict."} They are worked out again on each read from the same stored model, so they cannot drift.` };
}
