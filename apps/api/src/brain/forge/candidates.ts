/**
 * Research loops, engine candidates and promotions.
 *
 * A candidate is anything the Brain builds to investigate better: a model builder, a hypothesis rule, an experiment, a template,
 * a detector. Building it changes nothing in production. A candidate's stage is the furthest step it has EVIDENCE for, derived
 * in forge.ts; nothing here can mark a candidate promoted.
 */
export type CandidateKind = "model-builder" | "hypothesis-rule" | "experiment" | "template" | "detector" | "tool";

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
    qualification_suite: "S-X-STATE-SEQUENCE", measurement_only: true,
    note: "Library linking (both solc placeholder forms, nested libraries, plain CREATE), a fixed constructor-argument policy, fallback and receive writers, bytes and string arguments. Qualified on the real-forge fixtures of LOOP-3 (suite S-X-STATE-SEQUENCE, generated with the tools image). Compiler coverage is not addressed (L10). Not wired into any rule or route." },
  { id: "C-FUNCTION-ID-1", kind: "tool", version: "shared function-id parser (apps/api/src/brain/function-id.ts)", incumbent: "measurement runners splitting ids at the first '.' (LOOP-1 runner)",
    acts_on: ["L5"], proposal: null, built_in: ["apps/api/src/brain/function-id.ts", "apps/api/src/brain/function-id.test.ts"],
    qualification_suite: null, measurement_only: true,
    note: "Parses `Name@path.sol` ids and never guesses (an unreadable id is counted, not split). Built on feat/loop3-prereg with the withdrawn LOOP-3/1 runner; no measurement has used it yet." },
  { id: "C-SELECTION-1", kind: "tool", version: "dev-pool-selection/1 (selection checks S1 to S7)", incumbent: "a hand-written ordered list of repositories (LOOP-3/1)",
    acts_on: ["L12"], proposal: null, built_in: ["apps/api/src/brain/forge/selection.ts", "apps/api/src/brain/forge/selection.test.ts", "scripts/dev-pool-select.ts"],
    qualification_suite: null, measurement_only: true,
    note: "eval/dev-pool/POOL.md section 3 as code; forge.test.ts refuses a development loop on real code without a committed selection record whose checks all pass. First application 2026-12-03: no candidate passed (S5, solc 0.8.33; lesson L10)." },
];

/** One turn of the research loop, with what it cost and what it returned. Figures are copied from committed results. */
/**
 * Where a loop's real code came from (lesson L12). A development loop on real code names a committed selection record
 * (eval/dev-pool/pool.json) and the candidate in it, whose checks S1 to S7 must all pass (forge.test.ts). Loops that predate L12
 * are marked grandfathered with the reason; none is given a record it does not have.
 */
export type LoopSelection = { record: string; repository: string; head: string } | { grandfathered: string };
export interface Loop {
  id: string; date: string; candidate: string; setting: "synthetic" | "development" | "blind";
  /** true when the loop's target is code nobody wrote for the loop (a real repository) */
  real_code: boolean;
  /** false when the loop was withdrawn before anything ran */
  ran: boolean;
  selection: LoopSelection | null;
  record: string;                // committed result path
  metrics: { questions: number | null; brain_only: number | null; experiments_run: number | null; supported: number | null; abstained: number | null; seconds_experiments: number | null; ai_cost_usd: number };
  outcome: string;
  lessons: string[];
}
export const LOOPS: readonly Loop[] = [
  { id: "LOOP-1", date: "2026-12-03", candidate: "brain-hypotheses-state/1 on state-conditions/1", setting: "development", real_code: true, ran: true,
    selection: { grandfathered: "predates lesson L12 and the development pool: NSSC was chosen by hand (eval/dev/brain-h2-nssc-1/RULES.md) and is seen; no selection record exists and none is made up" },
    record: "eval/dev/brain-h2-nssc-1/result.json",
    metrics: { questions: 83, brain_only: 14, experiments_run: 60, supported: 0, abstained: 59, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Demonstration rule not met. Independence not established.", lessons: ["L1", "L2", "L3", "L4", "L5", "L6"] },
  { id: "LOOP-2", date: "2026-12-03", candidate: "C-H2-STATE-2", setting: "synthetic", real_code: false, ran: true, selection: null, record: "apps/api/src/brain/forge/qualification.generated.ts",
    metrics: { questions: null, brain_only: null, experiments_run: 0, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Qualification on synthetic twins: see the generated qualification record.", lessons: ["L7"] },
  { id: "LOOP-3", date: "2026-12-03", candidate: "C-X-STATE-SEQUENCE-2", setting: "synthetic", real_code: false, ran: true, selection: null, record: "apps/api/src/integration/brain-experiment-reach.integration.test.ts",
    metrics: { questions: null, brain_only: null, experiments_run: null, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "Expectations written before the first real-forge run. One failed (LibLinkedPauseOldGuarded abstained library_ambiguous), kept, and fixed by an amendment whose own expectations were committed before its run. Real code: NOT MEASURED.",
    lessons: ["L9", "L10", "L11"] },
  { id: "LOOP-3/1", date: "2026-12-03", candidate: "C-H2-STATE-2", setting: "development", real_code: true, ran: false,
    selection: { grandfathered: "predates lesson L12, and is the failure L12 records: a hand-written list picked a seen repository whose targets are test code; withdrawn before running (eval/dev/brain-loop3-unseen-1/WITHDRAWN.md)" },
    record: "eval/dev/brain-loop3-unseen-1/WITHDRAWN.md",
    metrics: { questions: null, brain_only: null, experiments_run: null, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 },
    outcome: "withdrawn before running", lessons: ["L12"] },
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
