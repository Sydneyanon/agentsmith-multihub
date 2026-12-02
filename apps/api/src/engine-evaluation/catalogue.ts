/**
 * What the Engine Control Room evaluates: the metric definitions and gates of docs/architecture/sentinel-plan.md §6 (copied exactly;
 * a metric with no approved threshold says so), and the engines and AI components that exist, with their integration status as
 * recorded in docs/research-runs/rehearsal-1/README.md ("Per-engine accounting") and docs/architecture/engine-capability-audit-2026-12.md.
 * No number lives here: measurements come only from the generated registry (registry.generated.ts).
 */

export type EngineKind = "producer" | "heuristic_producer" | "executor" | "measurement_only";
export type Direction = "up" | "down";

export interface MetricDef {
  id: string;
  label: string;
  definition: string;
  direction: Direction;
  /** Kinds the metric applies to (sentinel-plan §6.1 "kinds"). */
  kinds: EngineKind[] | "all" | "all_except_measurement_only";
  /**
   * The only bands sentinel-plan §6 defines are gates. `null`: no approved threshold exists, and none is invented.
   * - `zero`: excellent iff the value is exactly 0, failing otherwise (zero tolerance).
   * - `one_if_deterministic`: excellent iff exactly 1 for a deterministic engine, failing otherwise; undefined for others.
   */
  gate: "zero" | "one_if_deterministic" | null;
  gateSource: string | null;
}

export const METRICS: MetricDef[] = [
  { id: "precision.verified", label: "Verified precision", definition: "items at tier ≥ reproduced or human-confirmed ÷ items with a non-abstaining independent evaluation", direction: "up", kinds: ["producer", "heuristic_producer"], gate: null, gateSource: null },
  { id: "fdp", label: "False discovery proportion", definition: "false ÷ all mechanical candidates (FP-CTRL + FP-TWIN + FP-JUDGE)", direction: "down", kinds: ["producer", "heuristic_producer", "executor"], gate: null, gateSource: null },
  { id: "fpr_ctrl", label: "False alarms on safe controls", definition: "alarmed exercised safe controls ÷ exercised safe controls (K10 exercise rule)", direction: "down", kinds: "all_except_measurement_only", gate: "zero", gateSource: "sentinel-plan §6.1 (gate 0), §6.3 item 2, §6.4 R1" },
  { id: "recall.strict", label: "Strict recall", definition: "strictly matched seeds ÷ seeds (sealed or open held-out only)", direction: "up", kinds: ["producer", "heuristic_producer", "executor"], gate: null, gateSource: null },
  { id: "reproducibility", label: "Reproducibility", definition: "identical outputs on identical inputs ÷ repeat pairs", direction: "up", kinds: "all", gate: "one_if_deterministic", gateSource: "sentinel-plan §6.1 (deterministic: must be 1), §6.3 item 2, §6.4 R3" },
  { id: "consistency", label: "Consistency", definition: "same lead key → same tier across repeat investigations ÷ pairs", direction: "up", kinds: ["producer", "heuristic_producer"], gate: null, gateSource: null },
  { id: "evidence_quality", label: "Evidence quality", definition: "items with hash-verified spans and complete raw outputs ÷ items", direction: "up", kinds: "all", gate: null, gateSource: null },
  { id: "independent_contribution", label: "Independent contribution", definition: "the engine's verified items not verified via any other engine ÷ the engine's verified items", direction: "up", kinds: ["producer", "heuristic_producer"], gate: null, gateSource: null },
  { id: "coverage.contracts", label: "Coverage (contracts)", definition: "examined ÷ examinable (contracts)", direction: "up", kinds: "all", gate: null, gateSource: null },
  { id: "coverage.files", label: "Coverage (files)", definition: "examined ÷ examinable (files)", direction: "up", kinds: "all", gate: null, gateSource: null },
  { id: "abstention.named", label: "Named abstentions", definition: "abstentions with a non-`other` cause ÷ abstentions", direction: "up", kinds: "all", gate: null, gateSource: null },
  { id: "noise", label: "Noise", definition: "weakened + negative-control + off-target ÷ emitted (Weirdness v0's definition)", direction: "down", kinds: ["heuristic_producer"], gate: null, gateSource: null },
  { id: "fidelity.replay", label: "Replay fidelity", definition: "would-be claims replayed in EVM with agreement ÷ replayed", direction: "up", kinds: ["measurement_only"], gate: null, gateSource: null },
  { id: "cost.per_verified", label: "Cost per verified item", definition: "agent or API tokens, or wall time, ÷ verified items (undefined at 0)", direction: "down", kinds: "all", gate: null, gateSource: null },
];

export function metricAppliesTo(m: MetricDef, kinds: EngineKind[]): boolean {
  if (m.kinds === "all") return true;
  if (m.kinds === "all_except_measurement_only") return kinds.some((k) => k !== "measurement_only");
  return kinds.some((k) => (m.kinds as EngineKind[]).includes(k));
}

export type Integration =
  | "integrated"            // runs as a step of the research workflow
  | "optional_stage"        // integrated, but off unless an approval stage and pinned tools enable it
  | "restricted_target"     // integrated only for one approved target
  | "attended_only"         // operator-run engine loop, not part of the unattended research workflow
  | "development_only"      // only in scripts or development runs
  | "comparator"            // a frozen comparison arm, not a production engine
  | "not_measured_as_system"
  | "not_an_engine";        // exists elsewhere in the product but has no research-engine role

export interface ComponentDef {
  id: string;
  name: string;
  kinds: EngineKind[];
  deterministic: boolean;
  /** Identity strings as they appear in records (capability ids, analyzer names). */
  identities: string[];
  /** Workflow step keys whose records in this database show the component running. */
  stepKeys: string[];
  integration: Integration;
  status: string;
  evidence: string;
  /** How it is configured and run (facts from the code: step, runtime, inputs, claims, pin). No measured figure here. */
  config: Array<[string, string]>;
  /** The next improvement the evidence points to (judgement, no figures: those come from the registry). */
  improve: string;
  /** The version the card leads with, as recorded in the registry (the latest registered candidate); others stay in the history. */
  currentVersion?: string;
}

export const COMPONENTS: ComponentDef[] = [
  { id: "structural", name: "Structural analyzer", currentVersion: "structural-candidate-3@48d9a38", kinds: ["producer"], deterministic: true,
    identities: ["solidity-structural-specialists@1", "structural-analyzer", "structural-solidity/2"], stepKeys: ["analyze_structure"],
    integration: "integrated", status: "Built, tested, integrated: the research workflow's analysis step. Frozen baseline at 88031fc.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting); eval/candidates.json",
    config: [["Runs", "research workflow step analyze_structure"], ["Runtime", "in-process, seconds"], ["Inputs", "sealed snapshot (.sol)"], ["Claims", "reentrancy, access-control, initializer, delegatecall, selfdestruct, unchecked-call, tx-origin"], ["Pinned by", "commit and tree hash (eval/candidates.json)"]],
    improve: "Initializer and proxy (delegatecall) patterns, then a real-code baseline on heldout5 before further tuning." },
  { id: "challenge", name: "Independent challenge (execution validators)", kinds: ["executor"], deterministic: true,
    identities: ["agentsmith-execution-validators@1"], stepKeys: ["challenge_leads", "challenge_target"],
    integration: "integrated", status: "Built, tested, integrated (challenge_leads). Same parser family as the structural analyzer, so its support is not independent corroboration.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting)",
    config: [["Runs", "research workflow step challenge_leads"], ["Runtime", "in-process, seconds"], ["Covers", "six classes; abstains on the rest"], ["Independence", "same parser family as the structural analyzer"]],
    improve: "A cross-family validator (Foundry reproduction or a different parser), so support counts as evidence." },
  { id: "slither", name: "Slither stage", kinds: ["producer", "heuristic_producer"], deterministic: true,
    identities: ["slither@0.11.3"], stepKeys: ["slither_scan"],
    integration: "optional_stage", status: "Built, tested, optional stage: needs approval stage slither_scan, SLITHER_SCAN_ENABLED=true and pinned binaries (tools image). Not in the first-run plan.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting); apps/api/src/engine/capabilities.ts",
    config: [["Runs", "step slither_scan, only with approval stage and pinned binaries"], ["Runtime", "local tool, seconds to minutes"], ["Inputs", "sealed snapshot and a pinned solc"], ["Pinned by", "slither 0.11.3 (tools lock)"]],
    improve: "Filter informational detectors and version the detector-to-class map so changes are measurable." },
  { id: "apex", name: "APEX (shadow)", kinds: ["measurement_only"], deterministic: true,
    identities: ["apex-shadow/1", "apex-state-explorer@0-prototype"], stepKeys: ["apex_shadow"],
    integration: "restricted_target", status: "Built, tested; integrated only for one approved target (USX). Measurement only, never evidence.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting); apps/api/src/apex/shadow-target.ts",
    config: [["Runs", "step apex_shadow, only for the approved USX target"], ["Does", "deploys and explores states to measure, never to claim"]],
    improve: "Deployment recipes for multi-contract protocols (I3b) and named abstention causes." },
  { id: "foundry", name: "Foundry templates and reproduction", kinds: ["executor"], deterministic: true,
    identities: ["foundry-forge@1.5.1", "template-reproducer@1"], stepKeys: ["foundry_validate"],
    integration: "attended_only", status: "Built, tested; an engine-loop step, not a research step: the remote worker never claims it and the production direct worker refuses it. Needs the verified tools image.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting)",
    config: [["Runs", "engine-loop step foundry_validate (not unattended research)"], ["Does", "writes and runs a reproducing test offline, twice"], ["Pinned by", "forge 1.5.1 (tools lock)"]],
    improve: "Protocol-specific setup from deployment recipes; integrate behind the verified tools image." },
  { id: "weirdness", name: "Weirdness v0", kinds: ["heuristic_producer"], deterministic: true,
    identities: ["weirdness-rules@0"], stepKeys: ["weirdness_questions", "weirdness_challenge"],
    integration: "development_only", status: "Built, unit-tested, preregistered; development only (its identity row is a draft). Emits questions, not claims.",
    evidence: "docs/research-runs/rehearsal-1/README.md (per-engine accounting); docs/research-runs/weirdness-v0/README.md",
    config: [["Runs", "development runs only (draft identity row)"], ["Rules", "W1 guard gap, W2 co-write gap, W3 bound gap, W4 return outlier, W5a/b twin differences"], ["Output", "questions for a human, never claims"]],
    improve: "Retire or retune the noisy rules; keep the precise ones as cross-checks; re-test on a fresh blind set." },
  { id: "claude", name: "Claude specialists (attended analysis and challenge)", kinds: ["producer"], deterministic: false,
    identities: ["claude-hunter@1", "claude-accounting@1"], stepKeys: ["specialist_review", "investigate_target", "challenge_target"],
    integration: "attended_only", status: "Built (T-203): attended specialists run by an operator in the engine loop; no unattended production role. No scored measurement exists.",
    evidence: "apps/api/src/engine/capabilities.ts (ATTENDED_SPECIALISTS); docs/architecture/ai-agent-audit-2026-12.md",
    config: [["Runs", "operator-driven engine loop; no unattended production role"], ["Model", "recorded per run"]],
    improve: "Score once on heldout5 under a token budget (owner decision O4)." },
  { id: "baseline", name: "Baseline prototype (comparison arm B)", kinds: ["producer"], deterministic: true,
    identities: ["baseline-prototype"], stepKeys: [],
    integration: "comparator", status: "Frozen comparator used to score each structural candidate; not a production engine.",
    evidence: "eval/baseline-prototype/; eval/results/*-baseline.json",
    config: [["Role", "frozen comparator every structural candidate must beat"]],
    improve: "None: it stays frozen." },
  { id: "combined", name: "Combined system (arm C)", kinds: ["producer"], deterministic: false,
    identities: [], stepKeys: [],
    integration: "not_measured_as_system", status: "No combined-system measurement exists: I7 (arms and scorer) is not started and the sealed arms are paused.",
    evidence: "docs/architecture/sentinel-i8-prerequisites.md §1",
    config: [["Role", "all engines together (arm C)"]],
    improve: "Build I7 (arms and scorer) so the combined system can be measured." },
  { id: "grok", name: "Grok", kinds: ["producer"], deterministic: false,
    identities: [], stepKeys: [],
    integration: "not_an_engine", status: "Not operational as an engine. Grok appears only as a Council chat participant through manual relay; no research-engine component, step or record exists.",
    evidence: "apps/api/src/council/rules.ts (PARTICIPANTS); no grok symbol under apps/api/src/engine or apps/api/src/analysis",
    config: [["Role", "Council chat participant through manual relay"]],
    improve: "None as an engine." },
];
