/**
 * A Brain hypothesis meets an experiment through the decision ledger: the prediction is stored BEFORE the experiment (a decision
 * with the options considered), and the result is stored AFTER (its one outcome), by the ledger's own append-only rules. A result
 * that neither supports nor rejects the hypothesis grades the prediction as not graded (null), never as correct or wrong.
 *
 * Nothing here runs an experiment. Nothing here creates a lead, a finding or a learned change.
 */
import type { Pool } from "pg";
import type { EngineProfile } from "./engines.js";
import { HYPOTHESIS_RULES_VERSION, type BrainHypothesis } from "./hypothesize.js";
import { recordDecision, recordOutcome, type DecisionOption } from "./ledger.js";

export const HYPOTHESIS_ROUTER_VERSION = "brain-hypothesis-router/1";
/** the analysis family the shared protocol model is built by: a hypothesis derived from the model shares it */
const MODEL_FAMILY = "agentsmith-solidity-parser";
export interface HypothesisRoute { engine: string; selected: boolean; rule: string; reason: string; relation: "same-family" | "cross-family" | "unknown-family" }

/**
 * Which engines test or challenge a Brain hypothesis, and why each is taken or left. Fixed rules, no learned part:
 * Q1 an engine in the model's own analysis family is not an independent check of a hypothesis read from that model;
 * Q2 an engine that is not available here cannot be selected;
 * Q3 execution is selected only when an execution experiment for this rule is available to the caller (a measurement, not an approved oracle);
 * Q4 another producer of a different family is selected as a comparison: did it raise the same functions on its own?
 */
export function routeForHypothesis(h: BrainHypothesis, profiles: EngineProfile[], opts: { executionExperiment: string | null }): HypothesisRoute[] {
  return profiles.map((p): HypothesisRoute => {
    const relation = p.analysis_family === null ? "unknown-family" : p.analysis_family === MODEL_FAMILY ? "same-family" : "cross-family";
    const out = (selected: boolean, rule: string, reason: string): HypothesisRoute => ({ engine: p.id, selected, rule, reason, relation });
    if (relation === "same-family") return out(false, "Q1", `shares the analysis family of the model this hypothesis was read from (${MODEL_FAMILY}): it would re-read the same facts, which is not an independent check`);
    if (p.role === "reproduce") {
      if (!opts.executionExperiment) return out(false, "Q3", "no execution experiment for a two-call sequence is available here: the approved template tests one call (owner decision OD-1)");
      if (!p.available_here.available) return out(false, "Q2", `not available here: ${p.available_here.reason}`);
      return out(true, "Q3", `executes the proposed sequence (${opts.executionExperiment}, a measurement and not an approved oracle); different analysis family (${p.analysis_family}), so the result does not depend on the model's reading of the source`);
    }
    if (!p.available_here.available) return out(false, "Q2", `not available here: ${p.available_here.reason}`);
    if (p.role === "produce" && relation === "cross-family" && p.declared.classes.includes("access-control")) return out(true, "Q4", `comparison only: a producer of another analysis family (${p.analysis_family}); whether it raised ${h.target.function} or ${h.target.unlocked_by} on its own is recorded, not treated as confirmation`);
    return out(false, "Q4", relation === "unknown-family" ? "analysis family unknown: never counted as independent, and it has no role for this hypothesis" : `has no role for this hypothesis (${p.role})`);
  });
}

export interface ExperimentResult { experiment: string; outcome: string; code: string; seconds: number | null; evidence: Array<{ kind: string; id: string }>; summary: string }
const GRADE: Record<string, boolean | null> = { supported: true, not_supported: false };

/** Stores the hypothesis, its prediction and the engines considered, before any experiment. Returns null where the ledger is not installed. */
export async function recordHypothesisPrediction(pool: Pool, input: { runId: string | null; repository?: string | null; commit?: string | null; modelSha256: string | null; hypothesis: BrainHypothesis; routes: HypothesisRoute[]; expectedSeconds?: { seconds: number | null; basis: string } }): Promise<string | null> {
  const h = input.hypothesis;
  const options: DecisionOption[] = [
    { kind: "action", ref: `test ${h.id}`.slice(0, 500), selected: input.routes.some((r) => r.selected && r.rule === "Q3"), reason: input.routes.some((r) => r.selected && r.rule === "Q3") ? "an execution experiment is available" : "no execution experiment is available: the hypothesis stays untested" },
    ...input.routes.map((r): DecisionOption => ({ kind: "engine", ref: r.engine, selected: r.selected, reason: `${HYPOTHESIS_ROUTER_VERSION} ${r.rule}: ${r.reason}` }))];
  return recordDecision(pool, {
    stage: "reproduction", runId: input.runId, repository: input.repository ?? null, commit: input.commit ?? null, hypothesisId: null,
    decidedBy: { kind: "policy", id: "brain-hypotheses", policyVersion: HYPOTHESIS_RULES_VERSION },
    observed: { brain_hypothesis: h.id, rule: h.rule, model_sha256: input.modelSha256, target: h.target, supporting_evidence: h.supporting_evidence, preconditions_not_checked: h.preconditions.length, engine_leads_on_these_functions: h.engine_leads_on_these_functions },
    believed: h.claim, prediction: h.prediction,
    expected: { seconds: input.expectedSeconds?.seconds ?? null, costUsd: 0, information: `supported, not supported or not applicable for ${h.target.function}`, basis: input.expectedSeconds?.basis ?? "no basis: no experiment of this kind has been timed" },
    rationale: `The Brain's own hypothesis, read from the stored model and not from an engine alert. Would be disproved by: ${h.disproved_by.join(" OR ")}`, options });
}

/** Stores what the experiment did and grades the prediction made before it. Never writes an explanation: none is invented afterwards. */
export async function gradeHypothesisExperiment(pool: Pool, decisionId: string | null, r: ExperimentResult): Promise<{ outcome_id: string | null; prediction_correct: boolean | null }> {
  const correct = r.outcome in GRADE ? GRADE[r.outcome]! : null;
  const id = await recordOutcome(pool, decisionId, { whatHappened: `${r.experiment}: ${r.outcome} (${r.code}). ${r.summary}`, actualSeconds: r.seconds, actualCostUsd: 0, evidence: r.evidence, predictionCorrect: correct, advanced: correct !== null });
  return { outcome_id: id, prediction_correct: correct };
}

export interface Comparison {
  brain_questions: number; functions_with_engine_leads: number; overlap: number; brain_only: number; engine_only: number;
  tested: number; supported: number; not_supported: number; not_applicable: number; abstained_or_failed: number; untested: number; adjudicated: number;
  false_positives: "NOT MEASURED"; misses: "NOT MEASURED"; note: string;
}
/** Brain questions against engine leads, by function. Counts of questions and leads; neither is a count of vulnerabilities. */
export function compareWithEngines(hypotheses: BrainHypothesis[], engineLeadFunctions: string[], outcomes: Array<{ hypothesis: string; outcome: string }> = []): Comparison {
  const leads = new Set(engineLeadFunctions); const touched = new Set<string>(); let overlap = 0;
  const key = (fn: string) => fn.split("(")[0]!;
  for (const h of hypotheses) { const fns = [key(h.target.function), key(h.target.unlocked_by)]; const hit = fns.filter((f) => leads.has(f)); if (hit.length) overlap++; for (const f of hit) touched.add(f); }
  const by = (o: string) => outcomes.filter((x) => x.outcome === o).length;
  const tested = by("supported") + by("not_supported") + by("not_applicable");
  return { brain_questions: hypotheses.length, functions_with_engine_leads: leads.size, overlap, brain_only: hypotheses.length - overlap, engine_only: [...leads].filter((f) => !touched.has(f)).length,
    tested, supported: by("supported"), not_supported: by("not_supported"), not_applicable: by("not_applicable"), abstained_or_failed: outcomes.length - tested, untested: hypotheses.length - outcomes.length, adjudicated: 0,
    false_positives: "NOT MEASURED", misses: "NOT MEASURED",
    note: "Overlap means an engine raised a lead on one of the two functions, not that it described the same interaction. A question no engine raised is not a discovery until it is tested and a person has judged it. False positives and misses need known answers or verdicts, and there are none for these questions." };
}
