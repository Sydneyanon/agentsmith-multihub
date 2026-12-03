/**
 * Research loops, engine candidates and promotions.
 *
 * A candidate is anything the Brain builds to investigate better: a model builder, a hypothesis rule, an experiment, a template,
 * a detector. Building it changes nothing in production. A candidate's stage is the furthest step it has EVIDENCE for, derived
 * in forge.ts; nothing here can mark a candidate promoted.
 */
export type CandidateKind = "model-builder" | "hypothesis-rule" | "experiment" | "template" | "detector";

export interface Candidate {
  id: string; kind: CandidateKind; version: string;
  /** what it would replace or extend if promoted; the incumbent stays in use until then */
  incumbent: string | null;
  acts_on: string[];             // lesson ids
  proposal: string | null;       // proposal id (proposals.ts)
  built_in: string[];            // committed files
  qualification_suite: string | null;  // suite id (qualify.ts), null when none exists yet
  measurement_only: boolean;
  note: string;
}

export const CANDIDATES: readonly Candidate[] = [
  { id: "C-H2-STATE-2", kind: "hypothesis-rule", version: "brain-hypotheses-state/2 on state-conditions/2", incumbent: "brain-hypotheses-state/1 on state-conditions/1",
    acts_on: ["L1", "L2", "L7"], proposal: "P-MODEL-DEFECT", built_in: ["apps/api/src/analysis/solidity/state-conditions.ts", "apps/api/src/brain/hypothesize-state.ts"],
    qualification_suite: "S-H2-STATE", measurement_only: false,
    note: "Version 1 stays in production and is pinned byte-identical (hypothesize-state.frozen.test.ts)." },
  { id: "C-X-STATE-SEQUENCE-2", kind: "experiment", version: "X-STATE-SEQUENCE@2-experiment", incumbent: "X-STATE-SEQUENCE@1-experiment",
    acts_on: ["L3", "L9"], proposal: "P-REACH",
    built_in: ["apps/api/src/engine/reproduction/brain-reach.ts", "apps/api/src/engine/reproduction/brain-state-sequence-2.ts", "apps/api/src/engine/reproduction/brain-two-call-2.ts", "apps/api/src/integration/brain-experiment-reach.integration.test.ts"],
    qualification_suite: null, measurement_only: true,
    note: "Library linking (both solc placeholder forms, nested libraries, plain CREATE), a fixed constructor-argument policy, fallback and receive writers, bytes and string arguments. Expected vs observed on 16 synthetic fixtures with real forge (LOOP-3); not yet in the static qualifier, so the stage stays BUILT. Compiler coverage is not addressed (L10). Not wired into any rule or route." },
];

/** One turn of the research loop, with what it cost and what it returned. Figures are copied from committed results. */
export interface Loop {
  id: string; date: string; candidate: string; setting: "synthetic" | "development" | "blind";
  record: string;                // committed result path
  metrics: { questions: number | null; brain_only: number | null; experiments_run: number | null; supported: number | null; abstained: number | null; seconds_experiments: number | null; ai_cost_usd: number };
  outcome: string;
  lessons: string[];
}
export const LOOPS: readonly Loop[] = [
  { id: "LOOP-1", date: "2026-12-03", candidate: "brain-hypotheses-state/1 on state-conditions/1", setting: "development", record: "eval/dev/brain-h2-nssc-1/result.json",
    metrics: { questions: 83, brain_only: 14, experiments_run: 60, supported: 0, abstained: 59, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Demonstration rule not met. Independence not established.", lessons: ["L1", "L2", "L3", "L4", "L5", "L6"] },
  { id: "LOOP-2", date: "2026-12-03", candidate: "C-H2-STATE-2", setting: "synthetic", record: "apps/api/src/brain/forge/qualification.generated.ts",
    metrics: { questions: null, brain_only: null, experiments_run: 0, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Qualification on synthetic twins: see the generated qualification record.", lessons: ["L7"] },
  { id: "LOOP-3", date: "2026-12-03", candidate: "C-X-STATE-SEQUENCE-2", setting: "synthetic", record: "apps/api/src/integration/brain-experiment-reach.integration.test.ts",
    metrics: { questions: null, brain_only: null, experiments_run: null, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Expectations written before the first real-forge run. One failed (LibLinkedPauseOldGuarded abstained library_ambiguous), kept, and fixed by an amendment whose own expectations were committed before its run. Real code: NOT MEASURED.",
    lessons: ["L9", "L10", "L11"] },
];

/**
 * A promotion is the owner's act, recorded here by hand in a reviewed commit. The Brain's code only proposes (forge.ts
 * `promotionRequest`), which never writes this list. Valid only with: the owner's approval, a reviewer who is not the candidate's
 * author, and a blind measurement on material the author never saw.
 */
export interface Promotion { candidate: string; approved_by_owner: { by: string; date: string }; independent_review: { reviewer: string; author: string; record: string }; blind_measurement: string }
export const PROMOTIONS: readonly Promotion[] = [];
export function promotionValid(p: Promotion): { valid: boolean; why: string[] } {
  const why: string[] = [];
  if (!p.approved_by_owner.by || !p.approved_by_owner.date) why.push("no owner approval");
  if (!p.independent_review.reviewer || p.independent_review.reviewer === p.independent_review.author) why.push("the reviewer is not independent of the author");
  if (!/^eval\/(heldout|blind)/.test(p.blind_measurement)) why.push("no blind measurement record");
  return { valid: why.length === 0, why };
}
