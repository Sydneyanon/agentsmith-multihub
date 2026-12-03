import { nonProductionReason } from "../target-eligibility.js";
import { createHash } from "node:crypto";
import { bountyScopeOfSnapshot, scopeOfPath, type ScopeStatus } from "../../acquisition/bounty-scope.js";
import type { Pool } from "pg";
import { ProgramIndex } from "./index.js";
import { challengeFinding, type ChallengeOutcome } from "./challenge.js";
import { validateReentrancy, type SimOutcome } from "./simulate.js";
import { CONDITION_ONLY_CLASSES, conditionValidatorsFor, conditionValidatorVersion, runConditionValidator, type ConditionValidator, type ModelInput } from "./validators/index.js";
import { analyzeSources, type Finding } from "./specialists.js";
import { buildProtocolModel, reachableCalls, type ProtocolModel } from "./protocol-model.js";
import type { AuthorityFacts } from "./authority.js";
import { canonicalJson, sha256Hex, type ResearchStore, type StepLease } from "../../research-state.js";
import { slitherScanOfSnapshot } from "./slither-record.js";
import { analysisIdentity, evaluationRelation, type EvaluationRelation } from "../../analysis-identity.js";
import { SLITHER_VERSION as SLITHER_PINNED } from "./keys.js";
import type { ResearchReads } from "../../research-port.js";
import { buildStateConditions, STATE_CONDITIONS_SCHEMA } from "./state-conditions.js";
import { buildSharedModel, modelReadRecord, readSharedModelOfRun, resolveImports, sectionStatuses, SHARED_MODEL_BLOB_LIMIT, SHARED_MODEL_SCHEMA, type SharedModelContext, type SharedModelRead } from "./shared-model.js";
import { addExternalGap, DEPENDENCY_DECLARING_FILES, deriveCoverage, renderCoverageMarkdown, type AnalysisCoverage, type CoverageInputs, type ExternalToolCoverage } from "./coverage.js";
import { dependencyContextOfRun, dependencyManifestOfRun } from "../../acquisition/dependency-step.js";
export type { AnalysisCoverage, ExternalToolCoverage } from "./coverage.js";
import { findingRecords, renderFindingsMarkdown, type FindingRecords } from "./findings.js";
import { APEX_EVALUATION_SQL, APEX_HYPOTHESIS_SQL, identifyLead, investigationsWithResolution, LeadSourceIndex, summariseInvestigations, type Investigation, type InvestigationSummary, type LeadIdentity, type LeadLocator, type SnapshotIdentityResolution } from "./lead-identity.js";

/**
 * Glue between the structural analysis and the durable research state (5.1): findings become evidence-linked hypotheses citing
 * hash-verified spans of a sealed snapshot; the execution validator's verdicts become recorded evaluations. Nothing is claimed
 * beyond what each stage actually did: a class with no independent validator is recorded as `inconclusive`, never as "supports".
 */
export const SPECIALIST_ID = "solidity-structural-specialists"; export const SPECIALIST_VERSION = "1";
export const VALIDATOR_ID = "reentrancy-execution-validator"; export const VALIDATOR_VERSION = "1";

export type StoredHypothesis = {
  id: string; finding: Finding; spanIds: string[]; /** set for an external producer's lead (e.g. "slither@0.11.3"); absent for the specialists' own */ producer?: string;
  /** the content-addressed canonical finding payload the analysis step stored for this hypothesis (the specialists' own leads only) */
  payloadSha256?: string;
  /** C2: the lead's identity under the current key scheme (the specialists' own leads of a run that built a shared model) */
  identity?: LeadIdentity;
  /** set when a stored hypothesis cannot be turned back into a challengeable finding: it is recorded as inconclusive with this reason, never skipped */
  unresolved?: string;
};

/**
 * The canonical finding payload (schema `agentsmith-finding/1`): exactly the fields the evaluators need, stored by the analysis step as a
 * content-addressed blob beside each hypothesis and referenced from its step output (`finding_payloads`: hypothesis id -> blob hash). The
 * challenge stage reads the hypotheses it challenges, and their findings, from these records; it never re-runs the analyzer or matches by
 * claim text.
 */
export const FINDING_PAYLOAD_SCHEMA = "agentsmith-finding/1";
export type FindingPayload = { schema: typeof FINDING_PAYLOAD_SCHEMA; hypothesis_id: string; snapshot_id: string; generator: string; class: Finding["class"]; contract: string; function: string; file: string; line: number; detail: Finding["detail"] };
export function findingPayload(hypothesisId: string, snapshotId: string, f: Finding): FindingPayload {
  return { schema: FINDING_PAYLOAD_SCHEMA, hypothesis_id: hypothesisId, snapshot_id: snapshotId, generator: `${SPECIALIST_ID}@${SPECIALIST_VERSION}`, class: f.class, contract: f.contract, function: f.function, file: f.file, line: f.line, detail: f.detail };
}
/** research_blobs holds at most 1 MiB per blob; a larger model is not stored (and the step says so) rather than truncated. */
const MODEL_BLOB_LIMIT = 1_048_576;
export type StoredProtocolModel = { sha256: string; stored: boolean; components: number; functions: number; callEdges: number; unknowns: number };
/** C1: the shared protocol model the analysis built beside the base model (shared-model.ts), as recorded by the analysis step. */
export type StoredStateConditions = { sha256: string; stored: boolean; schema: string; extends_sha256: string; counts: Record<string, number> };
export type StoredSharedModel = { sha256: string; stored: boolean; schema: string; base_sha256: string; sections: Record<string, string>; dependency_manifest_digest: string | null };

export async function readSnapshotSources(pool: Pool, snapshotId: string): Promise<Array<{ path: string; text: string }>> {
  const r = await pool.query<{ path: string; text: string }>(
    `SELECT f.path, convert_from(b.content, 'UTF8') AS text FROM repo_snapshot_files f JOIN research_blobs b ON b.content_sha256 = f.blob_sha256
      WHERE f.snapshot_id = $1 AND f.path LIKE '%.sol' ORDER BY f.path COLLATE "C"`, [snapshotId]);
  return r.rows;
}

/**
 * The reads the pipeline makes (option D's port, see research-port.ts). Given a pool, the SQL is exactly what these functions always
 * ran; given a `PipelineReads` (the remote worker's client), the same functions run with no database connection at all.
 */
export type PipelineReads = Pick<ResearchReads, "snapshotSources" | "specialistHypothesisId" | "hypothesisSpanIds">;
export function pipelineReads(pool: Pick<Pool, "query">): PipelineReads {
  return {
    snapshotSources: (snapshotId) => readSnapshotSources(pool as Pool, snapshotId),
    specialistHypothesisId: async (snapshotId, claim) =>
      (await pool.query<{ id: string }>("SELECT id FROM hypotheses WHERE snapshot_id = $1 AND claim = $2 AND generator_id = $3", [snapshotId, claim, SPECIALIST_ID])).rows[0]?.id ?? null,
    hypothesisSpanIds: async (hypothesisId) =>
      (await pool.query<{ span_id: string }>("SELECT span_id FROM hypothesis_evidence WHERE hypothesis_id = $1 ORDER BY (role = 'primary') DESC, span_id", [hypothesisId])).rows.map((x) => x.span_id),
  };
}
export type PoolOrReads = Pick<Pool, "query"> | PipelineReads;
export const asPipelineReads = (source: PoolOrReads): PipelineReads =>
  typeof (source as { query?: unknown }).query === "function" ? pipelineReads(source as Pick<Pool, "query">) : source as PipelineReads;

/**
 * A finding may only cite lines that exist in the sealed snapshot. One that does not is an analyzer attribution error: it is rejected
 * and reported as a problem (never stored, never "fixed up"), so one bad finding cannot abort the analysis of a whole repository and
 * no unverifiable evidence is ever recorded.
 */
export function rejectUncitableFindings(findings: Finding[], sources: ReadonlyArray<{ path: string; text: string }>): { kept: Finding[]; problems: string[] } {
  const lineCount = new Map(sources.map((s) => [s.path, s.text.split("\n").length]));
  const citable = (file: string, line: number) => Number.isInteger(line) && line >= 1 && line <= (lineCount.get(file) ?? 0);
  const kept: Finding[] = []; const problems: string[] = [];
  for (const f of findings) {
    const bad = f.spans.filter((s) => !citable(s.file, s.lineStart) || !citable(s.file, s.lineEnd));
    if (bad.length) problems.push(`finding rejected (analyzer attribution error): ${f.class} ${f.contract}.${f.function} cites ${bad.map((s) => `${s.file}:${s.lineStart}`).join(", ")}, which does not exist in the snapshot`);
    else kept.push(f);
  }
  return { kept, problems };
}

/**
 * The structural analysis as a PURE function of the sealed sources: the protocol model, the citable findings, the problems and the
 * counts. Nothing is written and nothing from the repository is executed (the sources are parsed as text). The API runs exactly this
 * on the sealed snapshot itself (option D, D3), bounded in CPU, wall time and memory (bounded-compute.ts); the direct worker runs it
 * in-process. `writeStructuralAnalysis` then records the result.
 */
export type ComputedStructure = {
  protocolModel: { json: string; sha256: string; components: number; functions: number; callEdges: number; unknowns: number };
  findings: Finding[]; problems: string[]; contracts: number; functions: number;
  /** leads whose target was a test, mock, script or archived file: analysed as context, never stored as leads (by reason) */
  nonProductionExcluded: { total: number; byReason: Record<string, number> };
  /** C1: present when the caller gave the snapshot identity (every repository_research analysis step does) */
  sharedModel?: { json: string; sha256: string; base_sha256: string; sections: Record<string, string>; dependency_manifest_digest: string | null };
  /** schema 2: the state-conditions extension, naming the schema 1 shared model by hash; present with the shared model */
  stateConditions?: { json: string; sha256: string; schema: string; counts: Record<string, number> };
  /** C2: one identity per finding, in the order of `findings`; present with the shared model */
  leadIdentities?: LeadIdentity[];
};
/** What a specialist finding points at: its primary statement, and the state variable its rule names (where the rule names one). */
export function findingLocator(f: Finding): LeadLocator {
  const written = [f.detail["writtenVariable"], f.detail["variable"]].filter((v): v is string => typeof v === "string" && v.length > 0 && !v.startsWith("<"));
  return { class: f.class, contract: f.contract, function: f.function, file: f.file, line: f.line, mechanismLines: [f.line], written };
}
export function computeStructuralAnalysis(sources: ReadonlyArray<{ path: string; text: string }>, shared?: SharedModelContext): ComputedStructure {
  const pm = buildProtocolModel(sources);
  const sm = shared ? buildSharedModel(sources, pm, shared) : null;
  const { findings, index, problems } = analyzeSources(sources);
  const cited = rejectUncitableFindings(findings, sources);
  // every source above fed the models and the analysis as context; only a lead's TARGET must be production code (target-eligibility.ts)
  const excluded: Record<string, number> = {}; const kept: Finding[] = [];
  for (const f of cited.kept) { const why = nonProductionReason(f.file); if (why) excluded[why] = (excluded[why] ?? 0) + 1; else kept.push(f); }
  const checked = { kept, problems: cited.problems };
  const fns = [...index.contracts.values()].reduce((n, c) => n + c.functions.length, 0);
  return {
    protocolModel: { json: pm.json, sha256: pm.sha256, components: pm.model.components.length, functions: pm.model.functions.length, callEdges: pm.model.callEdges.length, unknowns: pm.model.unknowns.length },
    findings: checked.kept, problems: [...problems, ...checked.problems], contracts: index.contracts.size, functions: fns,
    nonProductionExcluded: { total: cited.kept.length - kept.length, byReason: excluded },
    ...(sm ? { stateConditions: ((x) => ({ json: x.json, sha256: x.sha256, schema: STATE_CONDITIONS_SCHEMA, counts: x.doc.sections.state_conditions.counts as unknown as Record<string, number> }))(buildStateConditions(sources, { sha256: sm.sha256, base_sha256: pm.sha256 }, sm.doc.snapshot)),
      sharedModel: { json: sm.json, sha256: sm.sha256, base_sha256: pm.sha256, sections: sectionStatuses(sm.doc), dependency_manifest_digest: sm.doc.dependency_manifest_digest },
      leadIdentities: ((ix) => checked.kept.map((f) => identifyLead(ix, findingLocator(f))))(new LeadSourceIndex(sources, sm.doc, { model_sha256: sm.sha256, ...shared!.snapshot })) } : {}),
  };
}

/** Records a computed structural analysis under the step lease: the protocol model blob, evidence spans, hypotheses and finding payloads. */
export async function writeStructuralAnalysis(store: Pick<ResearchStore, "putBlob" | "createEvidenceSpan" | "createHypothesis">, lease: StepLease, snapshotId: string, c: ComputedStructure, options: { include?: (f: Finding) => boolean } = {}): Promise<{ stored: StoredHypothesis[]; problems: string[]; contracts: number; functions: number; protocolModel: StoredProtocolModel; nonProductionExcluded: ComputedStructure["nonProductionExcluded"]; sharedModel?: StoredSharedModel; stateConditions?: StoredStateConditions }> {
  // P1: the protocol model is built from the same sealed sources and stored content-addressed; the step output links it (T-149 stage 4)
  const bytes = Buffer.from(c.protocolModel.json, "utf8");
  const storedModel = bytes.length <= MODEL_BLOB_LIMIT ? (await store.putBlob(lease, bytes)).sha256 === c.protocolModel.sha256 : false;
  const { json: _json, ...counts } = c.protocolModel; void _json;
  const protocolModel: StoredProtocolModel = { ...counts, stored: storedModel };
  // C1: the shared model is stored content-addressed beside the base model it names; every other engine reads it by this hash
  let sharedModel: StoredSharedModel | undefined;
  if (c.sharedModel) {
    const sb = Buffer.from(c.sharedModel.json, "utf8");
    const ok = sb.length <= SHARED_MODEL_BLOB_LIMIT ? (await store.putBlob(lease, sb)).sha256 === c.sharedModel.sha256 : false;
    sharedModel = { sha256: c.sharedModel.sha256, stored: ok && storedModel, schema: SHARED_MODEL_SCHEMA, base_sha256: c.sharedModel.base_sha256, sections: c.sharedModel.sections, dependency_manifest_digest: c.sharedModel.dependency_manifest_digest };
  }
  // schema 2: the extension is stored beside the schema 1 model it names; the schema 1 bytes and hash are unchanged
  let stateConditions: StoredStateConditions | undefined;
  if (c.stateConditions && c.sharedModel) {
    const xb = Buffer.from(c.stateConditions.json, "utf8");
    const ok = xb.length <= SHARED_MODEL_BLOB_LIMIT ? (await store.putBlob(lease, xb)).sha256 === c.stateConditions.sha256 : false;
    stateConditions = { sha256: c.stateConditions.sha256, stored: ok && !!sharedModel?.stored, schema: c.stateConditions.schema, extends_sha256: c.sharedModel.sha256, counts: c.stateConditions.counts };
  }
  const stored: StoredHypothesis[] = []; const spanCache = new Map<string, string>();
  const span = async (file: string, line: number) => {
    const key = `${file}:${line}`; const have = spanCache.get(key); if (have) return have;
    const id = await store.createEvidenceSpan(lease, { snapshotId, path: file, lineStart: line, lineEnd: line }); spanCache.set(key, id); return id;
  };
  for (const [index, f] of c.findings.entries()) {
    if (options.include && !options.include(f)) continue; // an assignment scoped to target components stores only their findings
    const seen = new Set<string>(); const spans: Array<{ spanId: string; role: "primary" | "supporting" | "context" }> = [];
    for (const s of f.spans) { const k = `${s.file}:${s.lineStart}`; if (seen.has(k)) continue; seen.add(k); spans.push({ spanId: await span(s.file, s.lineStart), role: spans.length === 0 ? "primary" : s.role === "primary" ? "supporting" : s.role }); }
    const made = await store.createHypothesis(lease, {
      snapshotId, family: `solidity-${f.class}`, claim: f.claim, rationale: f.rationale + (f.assumptions.length ? ` Assumptions: ${f.assumptions.join("; ")}.` : ""),
      requiredChecks: f.requiredChecks, alternativeExplanations: f.alternatives, generator: { kind: "deterministic_rule", id: SPECIALIST_ID, version: SPECIALIST_VERSION }, spans,
    });
    const payload = await store.putBlob(lease, Buffer.from(canonicalJson(findingPayload(made.id, snapshotId, f)), "utf8"));
    stored.push({ id: made.id, finding: f, spanIds: spans.map((s) => s.spanId), payloadSha256: payload.sha256, ...(c.leadIdentities?.[index] ? { identity: c.leadIdentities[index] } : {}) });
  }
  return { stored, problems: c.problems, contracts: c.contracts, functions: c.functions, protocolModel, nonProductionExcluded: c.nonProductionExcluded, ...(sharedModel ? { sharedModel } : {}), ...(stateConditions ? { stateConditions } : {}) };
}

export async function runStructuralAnalysis(pool: PoolOrReads, store: Pick<ResearchStore, "putBlob" | "createEvidenceSpan" | "createHypothesis">, lease: StepLease, snapshotId: string, options: { include?: (f: Finding) => boolean } = {}): Promise<{ stored: StoredHypothesis[]; problems: string[]; contracts: number; functions: number; protocolModel: StoredProtocolModel }> {
  const sources = await asPipelineReads(pool).snapshotSources(snapshotId);
  return writeStructuralAnalysis(store, lease, snapshotId, computeStructuralAnalysis(sources), options);
}

/**
 * An EXTERNAL producer's stored leads (e.g. Slither's), as the input the independent evaluators need: the class, the contract, the
 * function and the location, with the hypothesis's own recorded spans (primary first). Nothing of the producer's reasoning is passed on,
 * so the evaluators judge the lead by their own method; a class with no validator is recorded as "no independent validator".
 */
export async function externalLeadsAsStored(pool: PoolOrReads, producer: string, leads: ReadonlyArray<{ hypothesisId: string; class: string; contract: string; function: string; file: string; line: number }>): Promise<StoredHypothesis[]> {
  const out: StoredHypothesis[] = []; const reads = asPipelineReads(pool);
  for (const l of leads) {
    const spans = await reads.hypothesisSpanIds(l.hypothesisId);
    const finding = { class: l.class as Finding["class"], contract: l.contract, function: l.function, file: l.file, line: l.line, claim: "", rationale: "", requiredChecks: [], alternatives: [], spans: [], chain: [], assumptions: [], confidence: "low", detail: {} } as Finding;
    out.push({ id: l.hypothesisId, finding, spanIds: spans, producer });
  }
  return out;
}

export type Validation = { hypothesisId: string; outcome: SimOutcome };

/**
 * How a validator's verdict is recorded (the evaluation outcome), precisely:
 *  - `supports`: the validator executed the claimed path in the model and observed the claimed effect (validated, with a trace);
 *  - `contradicts`: an EXECUTED COUNTEREXAMPLE: a control run shows the model can execute the claimed path, and the claim's own
 *    adversarial transaction on it reverts at an explicit check that negates the claim's mechanism, with the trace recorded
 *    (challenge.ts: `refutation: "counterexample"`). It holds in the modelled world only; it is a basis for a human `refuted` outcome,
 *    never an outcome itself;
 *  - `weakens`: the validator executed and did not observe the claimed effect, but nothing executed contradicts it (bounded search found
 *    no exploit, the statement was not reached, nothing observable changed). Every reentrancy refutation is of this kind: "no exploit in N
 *    bounded scenarios" is the absence of an observation, not a counterexample;
 *  - `inconclusive`: the validator abstained (something on the path is not modelled, the control run failed, the function is not found).
 */
export function challengeOutcome(c: Pick<ChallengeOutcome, "verdict" | "refutation" | "trace">): "supports" | "contradicts" | "weakens" | "inconclusive" {
  if (c.verdict === "validated") return "supports";
  if (c.verdict === "refuted") return c.refutation === "counterexample" && c.trace.length > 0 ? "contradicts" : "weakens";
  return "inconclusive";
}
/** the classes `challengeFinding` has a method for (reentrancy has its own validator, below) */
const CHALLENGED_CLASSES: ReadonlySet<string> = new Set(["access-control", "selfdestruct", "delegatecall", "initializer", "unchecked-call"]);

/**
 * One evaluation a validator produced, before it is recorded. `raw` is the validator's own result (its verdict object, trace and
 * reason), preserved as the evaluation's provenance blob; identity, version, family and method come from this code, never a request.
 */
export type PlannedEvaluation = {
  hypothesisId: string; evaluatorId: string; evaluatorVersion: string; outcome: "supports" | "weakens" | "contradicts" | "inconclusive";
  rationale: string; spanIds: string[]; inputSha256: string; raw: unknown; validation?: Validation;
};

/**
 * Independent challenge of the stored leads by execution, as a PURE function of the sealed sources and the stored hypotheses (by id):
 * reentrancy leads by the reentrancy validator, the challenged classes by `challengeFinding`, any other class recorded as "no independent
 * validator". Nothing from the repository is executed: the validators run a bounded model over the parsed text. The API runs exactly this
 * itself (option D, D1); the direct worker runs it in-process; `recordChallenge` records the result.
 */
export function computeChallenge(sources: ReadonlyArray<{ path: string; text: string }>, stored: readonly StoredHypothesis[], model: ModelInput | null = null): PlannedEvaluation[] {
  const index = new ProgramIndex(sources); const out: PlannedEvaluation[] = [];
  for (const h of stored) {
    const primary = h.spanIds[0]!;
    const condOnly = CONDITION_ONLY_CLASSES.has(h.finding.class);
    const evaluatorOf = (cls: string) => cls === "reentrancy" ? VALIDATOR_ID : CHALLENGED_CLASSES.has(cls) ? `execution-challenge-${cls}` : condOnly ? conditionValidatorsFor(cls)[0]!.id : "no-independent-validator";
    const versionOf = (cls: string) => cls === "reentrancy" ? VALIDATOR_VERSION : condOnly ? conditionValidatorVersion(conditionValidatorsFor(cls)[0]!) : "1";
    // a stored hypothesis that cannot be read back as a finding is recorded as inconclusive WITH the reason, never skipped
    if (h.unresolved) {
      out.push({ hypothesisId: h.id, evaluatorId: evaluatorOf(h.finding.class), evaluatorVersion: versionOf(h.finding.class), outcome: "inconclusive",
        rationale: `Not challenged: ${h.unresolved}.`.slice(0, 7900), spanIds: [], inputSha256: sha256Hex(`${h.id}|unresolved|${h.unresolved}`), raw: { abstained: "unresolved", reason: h.unresolved } });
      continue;
    }
    // the stored hypothesis names a function that the index re-parsed from the sealed snapshot does not contain: recorded, never skipped
    const missing = CHALLENGED_CLASSES.has(h.finding.class) || h.finding.class === "reentrancy" ? !index.findFunctions(h.finding.contract, h.finding.function)[0] : false;
    if (missing) {
      const why = `the stored hypothesis names ${h.finding.contract}.${h.finding.function}, which is not a function of the index re-parsed from the sealed snapshot`;
      const v: Validation | undefined = h.finding.class === "reentrancy" ? { hypothesisId: h.id, outcome: { verdict: "inconclusive", reason: why, trace: [], scenarios: 0, detail: {} } } : undefined;
      out.push({ hypothesisId: h.id, evaluatorId: evaluatorOf(h.finding.class), evaluatorVersion: versionOf(h.finding.class), outcome: "inconclusive",
        rationale: `The validator abstained: ${why}; the lead is not challenged.`, spanIds: [], inputSha256: sha256Hex(`${h.finding.claim}|inconclusive|${why}`), raw: { abstained: "function_not_found", reason: why }, ...(v ? { validation: v } : {}) });
      continue;
    }
    // the condition validators (validators/index.ts): the only evaluators of their classes; each tests a condition beyond the trigger
    if (condOnly) { for (const x of conditionValidatorsFor(h.finding.class)) out.push(conditionEvaluation(index, model, h, x, primary)); continue; }
    if (h.finding.class !== "reentrancy") {
      // a class with no challenger (e.g. an external producer's missing-zero-check) is "no independent validator", even when its
      // function cannot be found; for the specialists' own classes this is exactly the previous behaviour
      const c = CHALLENGED_CLASSES.has(h.finding.class) ? challengeFinding(index, h.finding) : null;
      if (!c) {
        out.push({ hypothesisId: h.id, evaluatorId: "no-independent-validator", evaluatorVersion: "1", outcome: "inconclusive",
          rationale: `No independent validator exists yet for ${h.finding.class} leads; this lead has only been produced by ${h.producer ?? "the specialist"} and has not been challenged.`, spanIds: [], inputSha256: sha256Hex(h.finding.claim), raw: { abstained: "no_validator", class: h.finding.class } });
        continue;
      }
      const outcome = challengeOutcome(c);
      const text = `${c.method}: ${c.reason}.${c.trace.length ? " Trace: " + c.trace.join(" | ") + "." : ""}${outcome === "contradicts" ? " This CONTRADICTS the lead in the modelled world (an executed counterexample, trace above); it is not a proof for a real deployment, and a refuted outcome still needs a human decision." : outcome === "weakens" ? " This weakens (does not eliminate) the lead: the claimed effect was not observed, but nothing executed contradicts it; the model is a bounded abstraction." : ""}`;
      out.push({ hypothesisId: h.id, evaluatorId: `execution-challenge-${h.finding.class}`, evaluatorVersion: "1", outcome, rationale: text.slice(0, 7900), spanIds: outcome === "inconclusive" ? [] : [primary], inputSha256: sha256Hex(`${h.finding.claim}|${c.verdict}|${c.reason}`), raw: c });
      continue;
    }
    const fn = index.findFunctions(h.finding.contract, h.finding.function)[0];
    const r = fn ? validateReentrancy(index, fn) : { verdict: "inconclusive" as const, reason: "function not found", trace: [], scenarios: 0, detail: {} };
    const outcome = r.verdict === "validated" ? "supports" : r.verdict === "refuted" ? "weakens" : "inconclusive";
    const body = r.verdict === "validated" ? `Executed model: ${r.reason}. Trace: ${r.trace.join(" | ")}` : r.verdict === "refuted" ? `Executed model, ${r.scenarios} bounded scenarios: ${r.reason}. This weakens (does not eliminate) the lead: the model is a bounded abstraction.` : `The validator abstained: ${r.reason}`;
    out.push({ hypothesisId: h.id, evaluatorId: VALIDATOR_ID, evaluatorVersion: VALIDATOR_VERSION, outcome, rationale: body.slice(0, 7900), spanIds: outcome === "inconclusive" ? [] : [primary], inputSha256: sha256Hex(`${h.finding.claim}|${r.verdict}|${r.reason}`), raw: r, validation: { hypothesisId: h.id, outcome: r } });
    // reentrancy also gets the condition validators of its class (the gas-stipend rule: it can weaken or abstain, never support)
    for (const x of conditionValidatorsFor("reentrancy")) out.push(conditionEvaluation(index, model, h, x, primary));
  }
  return out;
}

/**
 * One condition validator's evaluation of one hypothesis, from the lead's location only (class, contract, function, file, line: never the
 * producer's claim, rationale or statement pointers), the re-parsed sources and the shared model read by hash. The input hash names exactly
 * those inputs and the validator's identity, so the same lead, model and rule always give the same record.
 */
function conditionEvaluation(ix: ProgramIndex, model: ModelInput | null, h: StoredHypothesis, x: ConditionValidator, primary: string): PlannedEvaluation {
  const lead = { class: h.finding.class, contract: h.finding.contract, function: h.finding.function, file: h.finding.file, line: h.finding.line };
  const r = runConditionValidator(x, ix, model, lead);
  // the model's hash is in the provenance blob (raw.model_sha256) and the input hash, not in the text: the text is the same for every
  // run of the same snapshot content, whoever ran the challenge (the dossier of a direct and a remote run must agree)
  const head = `Condition validator ${x.id}@${r.version} (rule sha256 ${x.ruleSha256}; ${model ? "facts read from the shared protocol model by hash" : "shared protocol model not provided"}). Extra condition tested beyond the detector's trigger: ${x.condition}.`;
  const tail = r.outcome === "supports" ? " The condition holds in the code as parsed (model facts by hash); this is support in the sense of the tier rules, not a confirmation."
    : r.outcome === "weakens" ? " The condition is decidably false in the code as parsed: this weakens (does not eliminate) the lead." : " The validator abstained; this is NOT evidence that the issue is absent.";
  const verdict = r.outcome === "supports" ? "Holds" : r.outcome === "weakens" ? "Does not hold" : "Not decided";
  return { hypothesisId: h.id, evaluatorId: x.id, evaluatorVersion: r.version, outcome: r.outcome, rationale: `${head} ${verdict}: ${r.reason}.${tail}`.slice(0, 7900), spanIds: r.outcome === "inconclusive" ? [] : [primary],
    inputSha256: sha256Hex(canonicalJson({ hypothesis_id: h.id, validator: x.id, version: r.version, model_sha256: model?.sha256 ?? null, lead })), raw: { ...r, lead } };
}

export const VALIDATOR_OUTPUT_SCHEMA = "agentsmith-validator-output/1";
/** The provenance blob of one evaluation: identity and family from the registry, the input hash, the snapshot, and the raw result. */
export function validatorOutputBlob(e: PlannedEvaluation, snapshotId: string, ranBy: string): { output: Buffer; analysisFamily: string; method: string } {
  const id = analysisIdentity(e.evaluatorId);
  const analysisFamily = id?.analysisFamily ?? "unknown"; const method = id?.method ?? "unknown";
  const doc = { schema: VALIDATOR_OUTPUT_SCHEMA, validator_id: e.evaluatorId, validator_version: e.evaluatorVersion, analysis_family: analysisFamily, method, input_sha256: e.inputSha256,
    snapshot_id: snapshotId, hypothesis_id: e.hypothesisId, ran_by: ranBy, outcome: e.outcome, raw: e.raw ?? null };
  let output = Buffer.from(canonicalJson(doc), "utf8");
  if (output.length > MODEL_BLOB_LIMIT) output = Buffer.from(canonicalJson({ ...doc, raw: { truncated: true, raw_sha256: sha256Hex(canonicalJson(e.raw ?? null)) } }), "utf8");
  return { output, analysisFamily, method };
}

/** Records planned evaluations under the lease, each with its validator-output provenance blob. Returns the validations (reentrancy). */
export async function recordChallenge(store: Pick<ResearchStore, "recordEvaluation">, lease: StepLease, snapshotId: string, planned: readonly PlannedEvaluation[], recordedBy: "api" | "direct-worker"): Promise<Validation[]> {
  const out: Validation[] = [];
  for (const e of planned) {
    if (e.validation) out.push(e.validation);
    const prov = validatorOutputBlob(e, snapshotId, recordedBy);
    await store.recordEvaluation(lease, { hypothesisId: e.hypothesisId, evaluatorId: e.evaluatorId, evaluatorVersion: e.evaluatorVersion, outcome: e.outcome, rationale: e.rationale, spanIds: e.spanIds, inputSha256: e.inputSha256,
      provenance: { recordedBy, snapshotId, analysisFamily: prov.analysisFamily, method: prov.method, output: prov.output } });
  }
  return out;
}

/** Independent challenge of the leads by execution (compute, then record), in-process: the direct worker and the engine use this. */
export async function runChallenge(pool: PoolOrReads, store: Pick<ResearchStore, "recordEvaluation">, lease: StepLease, snapshotId: string, stored: StoredHypothesis[], model: ModelInput | null = null): Promise<Validation[]> {
  const sources = await asPipelineReads(pool).snapshotSources(snapshotId);
  return recordChallenge(store, lease, snapshotId, computeChallenge(sources, stored, model), "direct-worker");
}

export type DossierEntry = {
  hypothesis_id: string; class: string; function: string; claim: string; rationale: string; required_checks: unknown; alternative_explanations: unknown;
  generator: string; evidence: Array<{ path: string; lines: string; role: string; text: string; verified: boolean }>;
  evaluations: Array<{ evaluator: string; outcome: string; rationale: string }>; status: string | null; static_outcome: string | null; human_review: string;
  /** D: the claim as generated, with who generated it and from which analysis family */
  origin: { generator: string; generator_kind: string; analysis_family: string | null; method: string | null };
  /** D: each validator's identity, family and relation to the generator, with its latest outcome (one row per evaluator) */
  validators: DossierValidator[];
  /** D: latest `supports` evaluations, each labelled with its family relation (agreement is corroboration, never proof) */
  supporting_evidence: DossierEvidence[];
  /** D: latest `contradicts` and `weakens` evaluations, with the executed counterexample or the reason */
  contradicting_evidence: DossierEvidence[];
  /** D: agreement counted by family relation; shown as corroboration only */
  corroboration: { same_family: number; cross_family: number; unknown_family: number; note: string };
  /** D: an executed reproduction (a compiled test run, e.g. foundry-forge), or "none" */
  reproduction: "none" | Array<{ evaluator: string; outcome: string; rationale: string }>;
  /** D: the final assessment, derived from the database status and the evaluations; never "confirmed" without a human outcome */
  assessment: { verdict: DossierVerdict; text: string };
  /** D: what this entry's conclusion rests on and cannot show */
  uncertainty: string[];
  /** present only when the run carries an official bounty scope: whether the lead's primary location is in the selected scope */
  scope_status?: ScopeStatus;
  /**
   * Option D (D3): who established each part of this entry. `api_derived`: computed by the API itself on the sealed snapshot;
   * `worker_reported`: written by a worker (the direct worker, or the optional Slither stage that runs on a remote worker) and taken as
   * reported. An evaluation is `api_verified` only when the API ran the validator and recorded its provenance.
   */
  provenance: { claim: "api_derived" | "worker_reported"; evaluations: Array<{ evaluator: string; outcome: string; recorded_by: "api_verified" | "direct_worker" | "trusted_runner" | "worker_reported"; output_blob_sha256: string | null }> };
};
export type DossierProvenance = {
  snapshot: { status: "api_verified_against_github"; resolved_commit: string; tree_sha: string; files_matched: number; skips_verified: number; skips_unverified: number; verified_at: string; result_blob_sha256: string } | { status: "worker_reported" };
  analysis: "api_derived" | "worker_reported" | "not_analysed";
  challenge: "api_derived" | "worker_reported" | "not_run";
  external_tools: "worker_reported" | "none";
  note: string;
};
export type DossierVerdict = "withdrawn" | "reviewed" | "refuted" | "weakened" | "supported_cross_family" | "corroborated_same_family" | "supported_unknown_family" | "open";
export type DossierValidator = { evaluator: string; version: string; analysis_family: string | null; method: string | null; relation: EvaluationRelation; outcome: string };
export type DossierEvidence = { evaluator: string; analysis_family: string | null; relation: EvaluationRelation; outcome: string; rationale: string; cited: Array<{ path: string; lines: string }> };
export type ArchitectureSection =
  | { available: false; reason: string }
  | { available: true; model_sha256: string; builder: string; components: Array<{ id: string; kind: string; file: string; lines: string; content_sha256: string; state_roles: Array<{ variable: string; status: string; roles: string[] }>; authority: AuthoritySummary | null; entry_points: Array<{ fn: string; guarded: boolean; writes: string[]; external_calls: Array<{ kind: string; to: string; target_provenance: string | null; resolved_callee: string | null; at: string }>; unresolved_calls: Array<{ name: string; at: string }> }> }>; unknowns: Array<{ at: string; what: string }> };
export type AuthoritySummary = {
  roles: Array<{ variable: string; strength: string; holder: string; held_by: string | null; transfer: string; writers: string[] }>;
  open_authority_writes: string[]; callee_side_checks: string[]; factory_paths: string[]; proxy: string[]; initialisers: string[]; assumptions: string[]; unresolved: string[];
};
export type Dossier = {
  snapshot: { id: string; repository: string; commit_sha: string; file_count: number; manifest_sha256: string; verified: boolean };
  /** D3: which results the API verified or derived itself, and which are worker-reported observations */
  provenance: DossierProvenance;
  coverage: AnalysisCoverage;
  /** what produced the analysis, from the analysis step's own record (null fields: not recorded, e.g. builds before structural-solidity/2) */
  analyzer: { version: string | null; build_commit: string | null; image: string | null };
  summary: Record<string, number>; entries: DossierEntry[]; architecture: ArchitectureSection; limitations: string[]; content_sha256: string;
  /**
   * C1: the shared protocol model this dossier read BY HASH (re-hashed on read), with each section's status; absent for a run whose analysis
   * step recorded none. Sections that are `not_computed` are named with their reason: they are never shown as empty.
   */
  shared_model?: { sha256: string; base_sha256: string; schema: string; read: "by_hash"; sections: Record<string, string>; not_computed: Array<{ section: string; reason: string }>;
    unresolved_imports: number; unresolved_questions: number; dependency_manifest_digest: string | null } | { sha256: null; read: "unavailable"; reason: string };
  /** C2: the leads grouped by shared lead identity. Each investigation is counted ONCE, with every engine's hypothesis and evidence kept apart. */
  investigations: Investigation[];
  investigation_summary: InvestigationSummary;
  /** C2: every identity decision of this snapshot (merged, kept separate, split, unresolved, legacy), with rule, facts and provenance */
  identity_resolution: SnapshotIdentityResolution;
  /**
   * Step 4: the INTEGRATED investigation records (findings.ts): per investigation, every engine and family, hypothesis, evaluation,
   * reproduction record, cross-engine link and challenge, the finding tier with the rule that produced it, and the traceability.
   */
  findings: FindingRecords;
  /** the official bounty scope recorded on the run (null for runs without one): its evidence, and how many leads fall in and out of it */
  /**
   * review M7: present ONLY when the APEX shadow wrote hypotheses or evaluations (an integrity problem: it must write none). They are
   * excluded before anything above is computed; `status_tainted` names the hypotheses whose status (a database view) still counts one.
   */
  apex_excluded?: { hypotheses: number; evaluations: number; status_tainted: string[] };
  bounty_scope?: { programme: string; evidence: string; evidence_sha256: string; in_scope_files: number; in_scope_leads: number; out_of_scope_leads: number } | null;
};

/**
 * The coverage of the analysis behind a dossier (coverage.ts), from stored records only: the snapshot's manifest, the analysis step's
 * output, the stored protocol model (re-hashed), the shared model's import facts (or, for a run that recorded no shared model, the same
 * resolution derived here from the sealed sources) and the run's dependency manifest (re-checked against its digest).
 */
async function analysisCoverage(pool: Pool, snapshotId: string, shared: SharedModelRead | null): Promise<AnalysisCoverage> {
  const files = (await pool.query<{ path: string; stored: boolean; skip_reason: string | null }>(
    `SELECT path, blob_sha256 IS NOT NULL AS stored, skip_reason FROM repo_snapshot_files WHERE snapshot_id = $1 AND path LIKE '%.sol' ORDER BY path COLLATE "C"`, [snapshotId])).rows;
  const step = (await pool.query<{ workflow_run_id: string; output: { problems?: unknown; contracts?: unknown; functions?: unknown; protocol_model_sha256?: unknown; protocol_model_stored?: unknown } | null }>(
    `SELECT s.workflow_run_id, st.output FROM repo_snapshots s JOIN workflow_steps st ON st.workflow_run_id = s.workflow_run_id
      WHERE s.id = $1 AND st.step_key = 'analyze_structure' AND st.status = 'succeeded' ORDER BY st.completed_at DESC LIMIT 1`, [snapshotId])).rows[0];
  const out = step?.output ?? null;
  const inputs: CoverageInputs = { files, analysis: out ? { problems: Array.isArray(out.problems) ? out.problems.map(String) : [], contracts: typeof out.contracts === "number" ? out.contracts : null, functions: typeof out.functions === "number" ? out.functions : null } : null,
    model: null, imports: null, dependencies: null };
  if (!out || !files.some((f) => f.stored)) return deriveCoverage(inputs);
  const sha = typeof out.protocol_model_sha256 === "string" ? out.protocol_model_sha256 : null;
  const blob = sha ? (await pool.query<{ content: Buffer }>("SELECT content FROM research_blobs WHERE content_sha256 = $1", [sha])).rows[0] : undefined;
  if (sha && blob) {
    if (createHash("sha256").update(blob.content).digest("hex") !== sha) throw new Error("dossier refused: the stored protocol model does not match its recorded hash");
    const m = JSON.parse(blob.content.toString("utf8")) as ProtocolModel;
    inputs.model = { sha256: sha, inputs: m.inputs.map((x) => x.file), unknowns: m.unknowns };
  } else inputs.modelUnavailableReason = sha ? `the recorded protocol model ${sha} was not stored (too large for one blob), so the analysed inputs and the not-modelled constructs cannot be listed` : "no protocol model is recorded for this snapshot's analysis step, so the analysed inputs and the not-modelled constructs cannot be listed";
  const deps = await dependencyManifestOfRun(pool, step!.workflow_run_id); // throws when the recorded manifest does not match its digest
  inputs.dependencies = !deps.exists ? null : deps.manifest ?? { unreadable: "the run has an acquire_dependencies stage, but no dependency manifest is recorded for it (the stage did not succeed)" };
  if (!deps.exists) inputs.declaredDependencyConfig = (await pool.query<{ path: string }>("SELECT path FROM repo_snapshot_files WHERE snapshot_id = $1 AND path = ANY($2::text[])", [snapshotId, [...DEPENDENCY_DECLARING_FILES]])).rows.map((r) => r.path);
  const ext = shared?.available && shared.doc.sections.external_dependencies.status === "computed" ? shared.doc.sections.external_dependencies : null;
  if (ext && shared?.available) {
    if (deps.manifest && shared.doc.dependency_manifest_digest !== deps.manifest.digest) throw new Error("dossier refused: the shared protocol model was built from another dependency manifest than the run records");
    inputs.imports = { facts: ext.imports, provenance: "import facts of the shared protocol model the analysis step recorded (read by hash; shared_model.sha256)" };
  } else {
    // no shared model recorded (an analysis before it, or one too large to store): the same pure resolution, on the sealed sources, here
    // (usx-investigation-1: a run WITH a dependency manifest whose model was too large to store was reported as "dependency acquisition
    // was not requested"; the run's recorded manifest, digest re-checked above, is now the resolution context here too)
    const sources = await readSnapshotSources(pool, snapshotId);
    const ctx = deps.manifest ? await dependencyContextOfRun(pool, step!.workflow_run_id) : null;
    inputs.imports = { facts: resolveImports(sources, ctx), provenance: ctx
      ? `derived by the dossier builder from the sealed sources (no shared protocol model is stored); resolved against the snapshot and the run's dependency manifest ${ctx.manifest.digest}`
      : "derived by the dossier builder from the sealed sources (no shared protocol model is recorded); resolved against the snapshot only" };
  }
  return deriveCoverage(inputs);
}

async function analyzerRecord(pool: Pool, snapshotId: string): Promise<Dossier["analyzer"]> {
  const o = (await pool.query<{ output: { analyzer?: unknown; analyzer_build?: { commit?: unknown; image?: unknown } } | null }>(
    `SELECT st.output FROM repo_snapshots s JOIN workflow_steps st ON st.workflow_run_id = s.workflow_run_id
      WHERE s.id = $1 AND st.step_key = 'analyze_structure' AND st.status = 'succeeded' ORDER BY st.completed_at DESC LIMIT 1`, [snapshotId])).rows[0]?.output ?? null;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return { version: str(o?.analyzer), build_commit: str(o?.analyzer_build?.commit), image: str(o?.analyzer_build?.image) };
}

/** P3 consumer: what the dossier says about authority, with code locations, and with every unresolved or assumed path listed. */
function authoritySummary(a: AuthorityFacts | null, at: (e: { file: string; lineStart: number; lineEnd: number }) => string): AuthoritySummary | null {
  if (!a) return null;
  const L = (l: { file: string; line: number }) => `${l.file}:${l.line}`;
  return {
    roles: a.roles.map((r) => ({ variable: r.variable, strength: r.strength, holder: r.holder, held_by: r.heldBy ? `${r.heldBy.contract} (deploying contract; ${r.heldBy.evidence.map(L).join(", ")})` : null, transfer: r.transfer,
      writers: r.writers.map((w) => `${w.fn} [${w.control}${w.guardedBy.length ? ` by ${w.guardedBy.join(",")}` : ""}] @ ${L(w.at)}`) })),
    open_authority_writes: a.unguardedAuthorityWrites.map((w) => `${w.fn} writes ${w.variable} with no caller-side check @ ${L(w.at)}`),
    callee_side_checks: a.checks.filter((c) => c.side === "callee-side").map((c) => `${c.fn}: ${c.note} @ ${L(c.at)}`),
    factory_paths: a.factoryPaths.map((p) => `${p.from} -> ${p.callee}${p.reaches.length ? ` (${p.reaches.join(", ")})` : ""}: callee checks ${p.calleeChecks.map((c) => `${c.reads.join(",") || "?"} @ ${L(c.at)}`).join("; ")}; ${p.outerCallerGuarded ? "outer function has a caller-side check" : "**outer function has NO caller-side check**"} @ ${L(p.at)}`),
    proxy: a.proxy.map((p) => `${p.fallback} delegatecalls ${p.pointer} -> ${p.implementation} @ ${L(p.at)}; pointer writers: ${p.upgradeWriters.map((w) => `${w.fn} [${w.control}]`).join(", ") || "none found"}; ${p.note}`),
    initialisers: a.initialisers.map((i) => `${i.fn} (flag ${i.flag}) @ ${L(i.at)}: ${i.note}`),
    assumptions: a.externalAssumptions.map((x) => `${x.fn} @ ${L(x.at)}: ${x.why}`),
    unresolved: a.unresolved.map((u) => `${u.what}${u.at ? ` @ ${L(u.at)}` : ""}`),
  };
  void at;
}

/** P1 consumer: the dossier's architecture section, built ONLY from the protocol model the analysis step stored for this snapshot's run
 *  (located through the step output, re-hashed on read; a missing or mismatching model is reported, never reconstructed). */
async function architectureFromStoredModel(pool: Pool, snapshotId: string): Promise<ArchitectureSection> {
  const ref = (await pool.query<{ sha: string | null }>(
    `SELECT st.output->>'protocol_model_sha256' AS sha FROM repo_snapshots s JOIN workflow_steps st ON st.workflow_run_id = s.workflow_run_id
      WHERE s.id = $1 AND st.step_key = 'analyze_structure' AND st.status = 'succeeded' AND st.output ? 'protocol_model_sha256' ORDER BY st.completed_at DESC LIMIT 1`, [snapshotId])).rows[0];
  if (!ref?.sha) return { available: false, reason: "no protocol model is recorded for this snapshot's analysis step" };
  const blob = (await pool.query<{ content: Buffer }>("SELECT content FROM research_blobs WHERE content_sha256 = $1", [ref.sha])).rows[0];
  if (!blob) return { available: false, reason: `the recorded protocol model ${ref.sha} was not stored (too large for one blob)` };
  if (createHash("sha256").update(blob.content).digest("hex") !== ref.sha) throw new Error("dossier refused: the stored protocol model does not match its recorded hash");
  const m = JSON.parse(blob.content.toString("utf8")) as ProtocolModel;
  const at = (e: { file: string; lineStart: number; lineEnd: number }) => `${e.file}:${e.lineStart}${e.lineEnd !== e.lineStart ? `-${e.lineEnd}` : ""}`;
  return {
    available: true, model_sha256: ref.sha, builder: `${m.schema} ${m.builder}`,
    components: m.components.filter((c) => c.deployable).map((c) => ({
      id: c.id, kind: c.kind, file: c.file, lines: `${c.evidence.lineStart}-${c.evidence.lineEnd}`, content_sha256: c.contentSha256,
      // P2 roles, shown with basis and strength so a name-only "authority" is never mistaken for an enforced one
      state_roles: (m.stateRoles?.byComponent.find((x) => x.component === c.id)?.variables ?? []).map((v) => ({
        variable: v.variable, status: v.status, roles: v.roles.map((r) => `${r.role} (${r.basis}, ${r.strength}, ${r.rule} @ ${r.evidence.map((e) => `${e.file}:${e.line}`).join(", ")})`),
      })),
      authority: authoritySummary(m.authority?.byComponent.find((x) => x.component === c.id) ?? null, at),
      entry_points: m.functions.filter((f) => f.component === c.id && f.entryPoint).map((f) => ({
        fn: f.id, guarded: f.callerGuarded, writes: f.stateWrites,
        external_calls: reachableCalls(m, f.id).filter((e) => e.kind !== "unresolved").map((e) => ({ kind: e.kind, to: e.to, target_provenance: e.targetProvenance, resolved_callee: e.resolvedCallee ?? null, at: at(e.evidence) })),
        unresolved_calls: reachableCalls(m, f.id).filter((e) => e.kind === "unresolved").map((e) => ({ name: e.to, at: at(e.evidence) })),
      })),
    })),
    unknowns: m.unknowns.map((u) => ({ at: `${u.file}${u.line ? `:${u.line}` : ""}`, what: u.what })),
  };
}

/**
 * The optional Slither stage in the dossier (runs created with `slitherScan` only; otherwise nothing changes). A completed scan is listed
 * as an external tool with its generator; an abstention is listed with its code and reason, is added to the coverage problems (so the
 * dossier is PARTIAL, never presented as complete) and to the limitations. A stage that exists but has no recorded outcome is the same.
 */
async function addSlitherCoverage(pool: Pool, snapshotId: string, coverage: AnalysisCoverage, limitations: string[]): Promise<void> {
  const s = await slitherScanOfSnapshot(pool, snapshotId);
  if (!s.exists) return;
  const o = s.outcome ?? { status: "abstained" as const, code: "not_recorded", detail: "the Slither stage has no recorded outcome" };
  if (o.status === "tool_completed") {
    coverage.external_tools = [{ tool: "slither", pinned_version: SLITHER_PINNED, status: "completed", version: o.version, solc_version: o.solcVersion, generator: `slither@${o.version}`, leads: o.leads.length, informational_detections: o.informational, unanchored: o.unanchored, leads_not_recorded: o.notRecorded }];
    if (o.notRecorded > 0) addExternalGap(coverage, `Slither ${o.version}: ${o.notRecorded} mapped detections were not recorded (the per-run lead limit was reached)`);
    limitations[0] = `Leads generated by ${SPECIALIST_ID} come from deterministic rules over source text. Leads generated by slither@${o.version} come from Slither compiling the snapshot with solc ${o.solcVersion} on the worker (pinned, offline); nothing was run against a chain or tested with a fuzzer.`;
    limitations.push(`Slither leads are claims by an external tool, not evidence. Each is challenged by AgentSmith's own validators where its class has one; other classes are recorded as "no independent validator". ${o.informational} informational detections were counted, not stored${o.unanchored ? `; ${o.unanchored} mapped detections could not be anchored to the snapshot and were not stored` : ""}.`);
  } else {
    coverage.external_tools = [{ tool: "slither", pinned_version: SLITHER_PINNED, status: "abstained", code: o.code, detail: o.detail }];
    addExternalGap(coverage, `Slither ${SLITHER_PINNED} abstained (${o.code}): ${o.detail}`);
    limitations.push(`Slither ${SLITHER_PINNED} was requested for this run but abstained (${o.code}), so no Slither leads are included. That is NOT evidence that Slither would find nothing.`);
  }
}

const REVIEW_STATUSES = new Set(["reviews_disagree", "supported_by_review", "rejected_by_review", "needs_more_evidence", "review_inconclusive"]);
/**
 * D: the evidence-integrity part of a dossier entry, from the stored evaluations only (latest per evaluator, as the status view does).
 * Origin, supporting and contradicting evidence, each validator's identity and analysis family, the reproduction, the assessment and the
 * uncertainty are kept apart. Agreement is reported as corroboration from the same or another family, never as proof; nothing here says
 * "confirmed" (that needs a human outcome, which the dossier does not record).
 */
export function evidenceIntegrity(gen: { kind: string; id: string; version: string },
  evals: ReadonlyArray<{ id: string; evaluator_id: string; evaluator_version: string; outcome: string; rationale: string }>,
  cited: ReadonlyMap<string, Array<{ path: string; lines: string }>>, status: string | null, rationale: string, reviewCount: number,
): Pick<DossierEntry, "origin" | "validators" | "supporting_evidence" | "contradicting_evidence" | "corroboration" | "reproduction" | "assessment" | "uncertainty"> {
  const gi = analysisIdentity(gen.id);
  const latest = new Map<string, (typeof evals)[number]>(); for (const e of evals) latest.set(e.evaluator_id, e); // ordered by evaluator, then time
  const rows = [...latest.values()];
  const fam = (id: string) => analysisIdentity(id);
  const item = (e: (typeof evals)[number]): DossierEvidence => ({ evaluator: `${e.evaluator_id}@${e.evaluator_version}`, analysis_family: fam(e.evaluator_id)?.analysisFamily ?? null, relation: evaluationRelation(gen, e.evaluator_id), outcome: e.outcome, rationale: e.rationale, cited: cited.get(e.id) ?? [] });
  const validators: DossierValidator[] = rows.map((e) => ({ evaluator: `${e.evaluator_id}@${e.evaluator_version}`, version: e.evaluator_version, analysis_family: fam(e.evaluator_id)?.analysisFamily ?? null, method: fam(e.evaluator_id)?.method ?? null, relation: evaluationRelation(gen, e.evaluator_id), outcome: e.outcome }));
  const supporting = rows.filter((e) => e.outcome === "supports").map(item);
  const contradicting = rows.filter((e) => e.outcome === "contradicts" || e.outcome === "weakens").map(item);
  const count = (r: EvaluationRelation) => supporting.filter((s) => s.relation === r).length;
  const corroboration = { same_family: count("same-family"), cross_family: count("cross-family"), unknown_family: count("unknown-family"),
    note: "Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof." };
  const repro = rows.filter((e) => fam(e.evaluator_id)?.analysisFamily === "evm-execution");
  const has = (o: string) => rows.some((e) => e.outcome === o);
  let verdict: DossierVerdict; let text: string;
  if (status === "withdrawn") { verdict = "withdrawn"; text = "Withdrawn by a human; kept for the record."; }
  else if (status && REVIEW_STATUSES.has(status)) { verdict = "reviewed"; text = `Status from recorded reviews: ${status}. Technical evidence is listed separately; no outcome (confirmed or refuted) is recorded in this dossier.`; }
  else if (has("contradicts")) { verdict = "refuted"; text = "REFUTED in the modelled world: a validator executed a counterexample (see contradicting evidence). This is not a proof for a real deployment; a recorded refuted outcome still needs a human decision."; }
  else if (has("weakens")) { verdict = "weakened"; text = "Weakened: a validator executed the claimed path and did not observe the claimed effect, but nothing executed contradicts it. The lead stays open."; }
  else if (corroboration.cross_family > 0) { verdict = "supported_cross_family"; text = "Supported by evidence from a different analysis family than the generator. NOT confirmed: confirmation needs a human adjudication."; }
  else if (corroboration.same_family > 0) { verdict = "corroborated_same_family"; text = "Corroborated within the generator's own analysis family only (same substrate, different method). This is NOT independent confirmation."; }
  else if (corroboration.unknown_family > 0) { verdict = "supported_unknown_family"; text = "Supported by an evaluator whose analysis family is not recorded; it does not count as independent."; }
  else { verdict = "open"; text = "Open: no validator decided this lead. That is NOT evidence that the issue is absent."; }
  const uncertainty: string[] = [];
  if (rows.some((e) => fam(e.evaluator_id)?.method === "bounded-execution")) uncertainty.push("The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.");
  if (supporting.some((s) => s.relation === "same-family") || contradicting.some((s) => s.relation === "same-family")) uncertainty.push(`The validator shares the generator's analysis family (${gi?.analysisFamily ?? "?"}): a misreading by that substrate would affect both.`);
  for (const e of rows.filter((x) => x.outcome === "inconclusive")) uncertainty.push(`${e.evaluator_id} abstained: ${e.rationale.slice(0, 300)} The lead stays open; this is NOT evidence that the issue is absent.`);
  if (!rows.length) uncertainty.push("No evaluation is recorded; the lead is unchallenged.");
  if (!repro.length) uncertainty.push("No executed reproduction (compiled test on the EVM) is recorded.");
  if (/Assumptions: /.test(rationale)) uncertainty.push(`The generator recorded assumptions: ${rationale.slice(rationale.indexOf("Assumptions: ") + 13, rationale.indexOf("Assumptions: ") + 413)}`);
  if (!reviewCount) uncertainty.push("No review is recorded.");
  return {
    origin: { generator: `${gen.id}@${gen.version}`, generator_kind: gen.kind, analysis_family: gi?.role === "generator" ? gi.analysisFamily : gen.kind === "human" ? "human" : null, method: gi?.role === "generator" ? gi.method : null },
    validators, supporting_evidence: supporting, contradicting_evidence: contradicting, corroboration,
    reproduction: repro.length ? repro.map((e) => ({ evaluator: `${e.evaluator_id}@${e.evaluator_version}`, outcome: e.outcome, rationale: e.rationale })) : "none",
    assessment: { verdict, text }, uncertainty,
  };
}

/** What of the provenance is CONTENT (hashed): who established each part and the verified counts; not run-specific ids or times. */
const provenanceDigest = (p: DossierProvenance) => ({ ...p, note: undefined, snapshot: p.snapshot.status === "api_verified_against_github"
  ? { status: p.snapshot.status, files_matched: p.snapshot.files_matched, skips_verified: p.snapshot.skips_verified, skips_unverified: p.snapshot.skips_unverified } : p.snapshot });

/** D3: which parts of the dossier the API verified or derived itself, from stored records only. */
async function dossierProvenance(pool: Pool, snapshotId: string, keyed: boolean, entries: DossierEntry[]): Promise<DossierProvenance> {
  const v = keyed ? (await pool.query<{ resolved_commit: string; tree_sha: string; files_matched: number; skips_verified: number; skips_unverified: number; verified_at: Date; result_blob_sha256: string }>(
    "SELECT resolved_commit, tree_sha, files_matched, skips_verified, skips_unverified, verified_at, result_blob_sha256 FROM snapshot_verifications WHERE snapshot_id = $1", [snapshotId])).rows[0] : undefined;
  const steps = new Map((await pool.query<{ step_key: string; derived_by: string | null; status: string }>(
    "SELECT st.step_key, st.output->>'derived_by' AS derived_by, st.status FROM repo_snapshots s JOIN workflow_steps st ON st.workflow_run_id = s.workflow_run_id WHERE s.id = $1", [snapshotId])).rows.map((r) => [r.step_key, r]));
  const by = <N extends string>(key: string, none: N): N | "api_derived" | "worker_reported" => { const r = steps.get(key); return !r || r.status !== "succeeded" ? none : r.derived_by === "api" ? "api_derived" : "worker_reported"; };
  const external = entries.some((e) => e.generator.startsWith("slither@")) || steps.has("slither_scan") ? "worker_reported" as const : "none" as const;
  return {
    snapshot: v ? { status: "api_verified_against_github", resolved_commit: v.resolved_commit, tree_sha: v.tree_sha, files_matched: v.files_matched, skips_verified: v.skips_verified, skips_unverified: v.skips_unverified, verified_at: v.verified_at.toISOString(), result_blob_sha256: v.result_blob_sha256 } : { status: "worker_reported" },
    analysis: by("analyze_structure", "not_analysed" as const), challenge: by("challenge_leads", "not_run" as const), external_tools: external,
    note: "api_verified / api_derived: the API checked or computed this itself on the sealed snapshot (content against GitHub; analysis and validators re-run). worker_reported: taken as written by a worker (the direct worker, or a tool that runs on the remote worker); it is an observation, not an API-verified result.",
  };
}

/** Builds the dossier ONLY from stored records; spans are re-resolved and re-verified; fails closed if any cited span cannot be verified. */
export async function buildDossier(pool: Pool, store: ResearchStore, snapshotId: string): Promise<Dossier> {
  const snap = (await pool.query("SELECT id, repository, commit_sha, file_count, manifest_sha256 FROM repo_snapshots WHERE id = $1", [snapshotId])).rows[0];
  const verified = (await store.verifySnapshot(snapshotId)) as { ok?: boolean };
  // 0015 present: evaluation provenance and the API's GitHub verification are recorded (older schemas: everything is worker-reported)
  const keyed = (await pool.query<{ t: string | null }>("SELECT to_regclass('public.evaluation_provenance')::text AS t")).rows[0]?.t != null;
  const hs = (await pool.query<{ id: string; family: string; claim: string; rationale: string; required_checks: unknown; alternative_explanations: unknown; generator_kind: string; generator_id: string; generator_version: string }>(
    `SELECT id, family, claim, rationale, required_checks, alternative_explanations, generator_kind, generator_id, generator_version FROM hypotheses h WHERE h.snapshot_id = $1 AND NOT ${APEX_HYPOTHESIS_SQL("h")} ORDER BY claim COLLATE "C"`, [snapshotId])).rows;
  // review M7: what the APEX shadow wrote is excluded above, before anything is computed; it is counted here. The status view of the
  // database still counts an excluded evaluation, so the status of a hypothesis that carries one is named as tainted.
  const apex = (await pool.query<{ hypotheses: number; evaluations: number; tainted: string[] | null }>(
    `SELECT (SELECT count(*)::int FROM hypotheses h WHERE h.snapshot_id = $1 AND ${APEX_HYPOTHESIS_SQL("h")}) AS hypotheses,
            (SELECT count(*)::int FROM hypothesis_evaluations e JOIN hypotheses h ON h.id = e.hypothesis_id WHERE h.snapshot_id = $1 AND ${APEX_EVALUATION_SQL("e")}) AS evaluations,
            (SELECT array_agg(DISTINCT h.id::text ORDER BY h.id::text) FROM hypothesis_evaluations e JOIN hypotheses h ON h.id = e.hypothesis_id WHERE h.snapshot_id = $1 AND NOT ${APEX_HYPOTHESIS_SQL("h")} AND ${APEX_EVALUATION_SQL("e")}) AS tainted`, [snapshotId])).rows[0]!;
  const entries: DossierEntry[] = [];
  for (const h of hs) {
    const ev = (await pool.query<{ span_id: string; role: string }>("SELECT span_id, role FROM hypothesis_evidence WHERE hypothesis_id = $1 ORDER BY role, span_id", [h.id])).rows;
    const evidence: DossierEntry["evidence"] = [];
    for (const e of ev) {
      const r = await store.resolveSpan(e.span_id); const verifiedHash = await store.verifySpan(e.span_id).then((v) => v === "ok").catch(() => false);
      if (!r.ok || !verifiedHash) throw new Error(`dossier refused: a cited span of hypothesis ${h.id} cannot be verified`);
      evidence.push({ path: r.path, lines: `${r.lineStart}-${r.lineEnd}`, role: e.role, text: r.text.trim(), verified: true });
    }
    evidence.sort((a, b) => a.path.localeCompare(b.path) || a.lines.localeCompare(b.lines));
    const evals = (await pool.query<{ id: string; evaluator_id: string; evaluator_version: string; outcome: string; rationale: string }>(`SELECT e.id, e.evaluator_id, e.evaluator_version, e.outcome, e.rationale FROM hypothesis_evaluations e WHERE e.hypothesis_id = $1 AND NOT ${APEX_EVALUATION_SQL("e")} ORDER BY e.evaluator_id, e.created_at`, [h.id])).rows;
    // what each evaluation cites, re-resolved and re-verified like the hypothesis's own evidence (fail closed)
    const cited = new Map<string, Array<{ path: string; lines: string }>>();
    for (const e of evals) {
      const spans = (await pool.query<{ span_id: string }>("SELECT span_id FROM evaluation_evidence WHERE evaluation_id = $1 ORDER BY span_id", [e.id])).rows;
      const out: Array<{ path: string; lines: string }> = [];
      for (const s of spans) {
        const r = await store.resolveSpan(s.span_id); const ok = await store.verifySpan(s.span_id).then((v) => v === "ok").catch(() => false);
        if (!r.ok || !ok) throw new Error(`dossier refused: a span cited by an evaluation of hypothesis ${h.id} cannot be verified`);
        out.push({ path: r.path, lines: `${r.lineStart}-${r.lineEnd}` });
      }
      cited.set(e.id, out);
    }
    const reviews = (await pool.query<{ reviewer_kind: string; reviewer_id: string; review_mode: string; verdict: string }>("SELECT reviewer_kind, reviewer_id, review_mode, verdict FROM hypothesis_reviews WHERE hypothesis_id = $1 ORDER BY created_at, id", [h.id])).rows;
    const prov = keyed ? new Map((await pool.query<{ evaluation_id: string; recorded_by: string; output_blob_sha256: string }>("SELECT evaluation_id, recorded_by, output_blob_sha256 FROM evaluation_provenance WHERE evaluation_id = ANY($1::uuid[])", [evals.map((e) => e.id)])).rows.map((r) => [r.evaluation_id, r])) : new Map<string, { recorded_by: string; output_blob_sha256: string }>();
    const claimBy = (await pool.query<{ derived_by: string | null }>("SELECT st.output->>'derived_by' AS derived_by FROM hypotheses x JOIN workflow_steps st ON st.id = x.produced_by_step_id WHERE x.id = $1", [h.id])).rows[0]?.derived_by === "api" ? "api_derived" as const : "worker_reported" as const;
    const recordedBy = (by: string | undefined) => by === "api" ? "api_verified" as const : by === "direct-worker" ? "direct_worker" as const : by === "trusted-runner" ? "trusted_runner" as const : "worker_reported" as const;
    const st = (await store.getStatus(h.id)) as Record<string, unknown> | null;
    const cls = h.family.replace(/^solidity-/, "");
    const fn = h.generator_id === "slither" ? /^Slither \S+ \([^)]*\) in ([\w$]+(?:\.[\w$]+)?):/.exec(h.claim)?.[1] ?? "" : /^(\w+\.\w+)/.exec(h.claim)?.[1] ?? "";
    const status = (st?.status as string) ?? null;
    entries.push({ hypothesis_id: h.id, class: cls, function: fn, claim: h.claim, rationale: h.rationale, required_checks: h.required_checks, alternative_explanations: h.alternative_explanations,
      generator: `${h.generator_id}@${h.generator_version}`, evidence, evaluations: evals.map((e) => ({ evaluator: e.evaluator_id, outcome: e.outcome, rationale: e.rationale })),
      status, static_outcome: (st?.static_outcome as string) ?? null,
      human_review: reviews.filter((r) => r.reviewer_kind === "human").map((r) => `${r.review_mode} by ${r.reviewer_id}: ${r.verdict}`).join("; ") || "none recorded",
      ...evidenceIntegrity({ kind: h.generator_kind, id: h.generator_id, version: h.generator_version }, evals, cited, status, h.rationale, reviews.length),
      provenance: { claim: claimBy, evaluations: evals.map((e) => ({ evaluator: e.evaluator_id, outcome: e.outcome, recorded_by: recordedBy(prov.get(e.id)?.recorded_by), output_blob_sha256: prov.get(e.id)?.output_blob_sha256 ?? null })) } });
  }
  const summary: Record<string, number> = {};
  for (const e of entries) summary[e.status ?? "unknown"] = (summary[e.status ?? "unknown"] ?? 0) + 1;
  const limitations = [
    "Every item is a lead produced by deterministic rules over source text; nothing was compiled, run against a chain or tested with a fuzzer.",
    "Reentrancy, access-control, initializer, delegatecall, selfdestruct and unchecked-call leads are challenged by bounded execution of a modelled contract (a different method from the specialists); strict-equality, missing-zero-check, divide-before-multiply, locked-ether and uninitialized-state leads (and, for one decidable condition, reentrancy leads) are challenged by the condition validators, each testing a stated condition beyond the detector's trigger and abstaining where it is not decidable; tx.origin leads have no independent method and stay unchallenged.",
    "No human review is recorded for any item. Status values come from the database view and say so.",
    "The analysis is intra-repository: calls into code outside the snapshot, inline assembly and unresolved modifiers are not analysed (they are listed as assumptions where they affect a lead).",
  ];
  const architecture = await architectureFromStoredModel(pool, snapshotId);
  // C1: the shared model, read ONCE by the hash the analysis step recorded (throws on a hash mismatch: the dossier fails closed)
  const sharedRead = await sharedModelOfSnapshot(pool, snapshotId);
  const coverage = await analysisCoverage(pool, snapshotId, sharedRead); const analyzer = await analyzerRecord(pool, snapshotId);
  await addSlitherCoverage(pool, snapshotId, coverage, limitations); // no-op unless the run was created with the Slither stage
  const content = entries.map((e) => [e.class, e.function, e.claim, e.evidence.map((x) => `${x.path}:${x.lines}:${x.text}`), e.evaluations.map((x) => `${x.evaluator}:${x.outcome}`), e.status]);
  // The official bounty scope, when the run carries one: label every lead by its PRIMARY evidence location. Runs without a scope are
  // unchanged (no field, same content hash as before).
  const scope = await bountyScopeOfSnapshot(pool, snapshotId);
  let bountyScope: Dossier["bounty_scope"] = null;
  if (scope) {
    for (const e of entries) { const at = e.evidence.find((x) => x.role === "primary") ?? e.evidence[0]; e.scope_status = at ? scopeOfPath(scope, at.path) : "out_of_scope"; }
    const inScope = entries.filter((e) => e.scope_status === "in_scope").length;
    bountyScope = { programme: scope.programme, evidence: scope.evidence, evidence_sha256: scope.evidence_sha256, in_scope_files: scope.in_scope_paths.length, in_scope_leads: inScope, out_of_scope_leads: entries.length - inScope };
    limitations.push(`Bounty scope (${scope.programme}, evidence ${scope.evidence}, sha256 ${scope.evidence_sha256.slice(0, 12)}…): ${scope.in_scope_paths.length} files are in scope. The whole repository was analysed so that interactions are visible, but only leads whose primary location is in scope can be eligible bounty findings; every other lead is labelled OUT OF SCOPE.`);
  }
  const provenance = await dossierProvenance(pool, snapshotId, keyed, entries);
  // C2: one investigation per lead key (stored records only); C1: the shared model, read by the hash the analysis step recorded
  const { investigations, resolution: identity_resolution } = await investigationsWithResolution(pool, snapshotId);
  const investigation_summary = summariseInvestigations(investigations);
  const findings = await findingRecords(pool, snapshotId, investigations);
  if (findings.investigations.some((r) => r.reproductions.some((x) => !x.abstained))) limitations[0] = "Leads are produced by deterministic rules over source text (and by the pinned Slither). Template reproduction compiled the anchors' files with the pinned solc and executed preregistered tests twice, offline, in the sandbox, against the ORIGINAL bytecode; nothing ran against a live chain and nothing was fuzzed.";
  const sharedModel = dossierSharedModel(sharedRead);
  const hashed: unknown[] = [content, architecture.available ? architecture.model_sha256 : null, coverage, analyzer, provenanceDigest(provenance), entries.map((e) => [e.provenance.claim, e.provenance.evaluations.map((x) => `${x.evaluator}:${x.outcome}:${x.recorded_by}`)])];
  if (bountyScope) hashed.push(bountyScope, entries.map((e) => [e.hypothesis_id, e.scope_status]));
  // hashed only when present, so a dossier of a run without these records keeps the content hash it always had
  // (the shared model itself is a function of what is hashed already: the base model, the coverage and the snapshot; only a dependency set adds content)
  if (sharedModel?.sha256 && sharedModel.dependency_manifest_digest) hashed.push(["dependency_manifest", sharedModel.dependency_manifest_digest]);
  if (investigation_summary.multi_engine > 0) hashed.push(["investigations", investigations.filter((i) => i.contributions.length > 1).map((i) => [i.anchor, i.generators, i.assessment, i.contradictions.map((c) => [c.kind, c.for.engine, c.against.engine, c.against.stance])])]);
  // identity relationships (related, uncertain, split) are content too; hashed by what they say, never by run-specific ids
  if (identity_resolution.relationships.length) hashed.push(["identity_relationships", identity_resolution.decisions.filter((d) => d.decision === "kept_separate" || d.decision === "split").map((d) => [d.decision, d.relationship, d.rule, d.facts]).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))]);
  // step 4: the finding tiers are content (hashed by what they say: lead key, tier, rule clause, per-hypothesis tiers)
  if (findings.investigations.length) hashed.push(["finding_tiers", findings.summary.rule, findings.investigations.map((r) => [r.keyed_by_content, r.tier, r.tier_decision.clause, r.hypotheses.map((h) => h.tier).sort()]).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))]);
  const content_sha256 = createHash("sha256").update(JSON.stringify(hashed)).digest("hex");
  return { snapshot: { id: snap.id, repository: snap.repository, commit_sha: snap.commit_sha, file_count: snap.file_count, manifest_sha256: snap.manifest_sha256, verified: verified.ok === true }, provenance, coverage, analyzer, summary, entries, architecture, limitations, content_sha256, ...(sharedModel ? { shared_model: sharedModel } : {}), investigations, investigation_summary, identity_resolution, findings, ...(bountyScope ? { bounty_scope: bountyScope } : {}),
    ...(apex.hypotheses + apex.evaluations > 0 ? { apex_excluded: { hypotheses: apex.hypotheses, evaluations: apex.evaluations, status_tainted: apex.tainted ?? [] } } : {}) };
}

/**
 * The re-derivation of a shared model that was not stored (larger than one blob). Pure: the sealed sources, the snapshot identity, what
 * the analysis step RECORDED (the two hashes and the dependency-manifest digest) and the run's dependency context as re-read. The model is
 * used only when both re-derived hashes equal the recorded ones; a recorded manifest digest the re-read context does not carry is refused
 * before anything is built. (usx-investigation-1: the real USX models are 1.9 MB, so every consumer of the shared model had lost it.)
 */
export function rederiveSharedModel(sources: ReadonlyArray<{ path: string; text: string }>, snap: { repository: string; commitSha: string; manifestSha256: string }, recorded: { sha: string; base: string; dep: string | null },
  dependencies: SharedModelContext["dependencies"]): { ok: true; read: Extract<SharedModelRead, { available: true }>; base: ProtocolModel; record: Record<string, unknown> } | { ok: false; reason: string } {
  if ((recorded.dep ?? null) !== (dependencies?.manifest.digest ?? null)) return { ok: false, reason: `the analysis step recorded dependency manifest ${recorded.dep ?? "none"}, but the run's dependency manifest as re-read is ${dependencies ? dependencies.manifest.digest : "none"}, so the model is not re-derived` };
  const pm = buildProtocolModel(sources); const sm = buildSharedModel(sources, pm, { snapshot: { repository: snap.repository, commit_sha: snap.commitSha, manifest_sha256: snap.manifestSha256 }, dependencies });
  if (sm.sha256 !== recorded.sha || pm.sha256 !== recorded.base) return { ok: false, reason: `the model was not stored, and re-deriving it gave ${sm.sha256} (base ${pm.sha256}), not the recorded ${recorded.sha} (base ${recorded.base})` };
  return { ok: true, read: { available: true, sha256: sm.sha256, base_sha256: pm.sha256, doc: sm.doc }, base: pm.model,
    record: { sha256: sm.sha256, base_sha256: pm.sha256, schema: sm.doc.schema, read: "re_derived", verified: `re-derived from the sealed sources${dependencies ? ` and the run's dependency manifest ${dependencies.manifest.digest} (digest re-checked when read)` : ""}; both hashes equal the hashes the analysis step recorded` } };
}

/**
 * The run's shared model: by hash (re-hashed) when it is stored; otherwise, when the analysis step recorded it as NOT stored, the verified
 * re-derivation above (sources and dependency context re-read from the run's own records). `record` says which, for the consumer's output.
 * `base` is the protocol model when it was re-derived (a stored one is read by readBaseModel when needed).
 */
export async function readOrRederiveSharedModelOfRun(pool: Pool, runId: string, usedFor: string): Promise<{ read: SharedModelRead; base: ProtocolModel | null; record: Record<string, unknown> }> {
  const read = await readSharedModelOfRun(pool, runId);
  if (read.available) return { read, base: null, record: modelReadRecord(read, usedFor) };
  const o = (await pool.query<{ sha: string | null; base: string | null; stored: boolean | null; dep: string | null }>(`SELECT output->>'shared_model_sha256' AS sha, output->>'protocol_model_sha256' AS base,
    (output->>'shared_model_stored')::boolean AS stored, output->>'dependency_manifest_digest' AS dep FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'analyze_structure' AND status = 'succeeded'`, [runId])).rows[0];
  if (!o?.sha || !o.base || o.stored !== false) return { read, base: null, record: modelReadRecord(read, usedFor) };
  const snap = (await pool.query<{ id: string; repository: string; commit_sha: string; manifest_sha256: string }>(`SELECT id, repository, commit_sha, manifest_sha256 FROM repo_snapshots
    WHERE workflow_run_id = $1 AND sealed_at IS NOT NULL AND NOT (acquisition_report ? 'dependency_of') ORDER BY created_at LIMIT 1`, [runId])).rows[0];
  if (!snap) return { read, base: null, record: modelReadRecord(read, usedFor) };
  const r = rederiveSharedModel(await readSnapshotSources(pool, snap.id), { repository: snap.repository, commitSha: snap.commit_sha, manifestSha256: snap.manifest_sha256 },
    { sha: o.sha, base: o.base, dep: o.dep }, o.dep ? await dependencyContextOfRun(pool, runId) : null);
  if (!r.ok) { const un = { available: false as const, reason: `${read.reason}; ${r.reason}` }; return { read: un, base: null, record: modelReadRecord(un, usedFor) }; }
  return { read: r.read, base: r.base, record: { ...r.record, reason_not_by_blob: read.reason, used_for: usedFor } };
}

/** The shared model of a snapshot's run, read by hash and re-hashed; null when the analysis step recorded none. */
async function sharedModelOfSnapshot(pool: Pool, snapshotId: string): Promise<SharedModelRead | null> {
  const run = (await pool.query<{ workflow_run_id: string }>("SELECT workflow_run_id FROM repo_snapshots WHERE id = $1", [snapshotId])).rows[0];
  if (!run) return null;
  const recorded = (await pool.query("SELECT 1 FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'analyze_structure' AND status = 'succeeded' AND output ? 'shared_model_sha256'", [run.workflow_run_id])).rowCount;
  if (!recorded) return null;
  return readSharedModelOfRun(pool, run.workflow_run_id);
}
/** C1 consumer: what the dossier records about the shared model it read (by hash, re-hashed). Undefined when the analysis recorded none. */
function dossierSharedModel(r: SharedModelRead | null): Dossier["shared_model"] {
  if (!r) return undefined;
  if (!r.available) return { sha256: null, read: "unavailable", reason: r.reason };
  const s = r.doc.sections;
  const not_computed = (Object.entries(s) as Array<[string, { status: string; reason?: string }]>).filter(([, v]) => v.status === "not_computed").map(([section, v]) => ({ section, reason: v.reason ?? "" }));
  if (s.external_dependencies.status === "computed" && s.external_dependencies.dependency_set.status === "not_computed") not_computed.push({ section: "external_dependencies.dependency_set", reason: s.external_dependencies.dependency_set.reason });
  return { sha256: r.sha256, base_sha256: r.base_sha256, schema: r.doc.schema, read: "by_hash", sections: sectionStatuses(r.doc), not_computed,
    unresolved_imports: s.external_dependencies.status === "computed" ? s.external_dependencies.imports.filter((i) => i.resolution === "unresolved").length : 0,
    unresolved_questions: s.unresolved_questions.status === "computed" ? s.unresolved_questions.questions.length : 0, dependency_manifest_digest: r.doc.dependency_manifest_digest };
}

export function renderDossierMarkdown(d: Dossier): string {
  const o: string[] = [`# Research dossier: ${d.snapshot.repository} @ ${d.snapshot.commit_sha}\n`,
    `Snapshot ${d.snapshot.id}: ${d.snapshot.file_count} files, manifest \`${d.snapshot.manifest_sha256}\`, database verification ok=${d.snapshot.verified}. Content hash \`${d.content_sha256}\`.\n`,
    `**Provenance.** Snapshot content: ${d.provenance.snapshot.status === "api_verified_against_github" ? `API-VERIFIED against GitHub (commit ${d.provenance.snapshot.resolved_commit}, tree ${d.provenance.snapshot.tree_sha}, ${d.provenance.snapshot.files_matched} files matched, ${d.provenance.snapshot.skips_unverified} content skips unverified, at ${d.provenance.snapshot.verified_at})` : "WORKER-REPORTED (not verified by the API)"}; analysis: ${d.provenance.analysis.replace("_", " ")}; challenge: ${d.provenance.challenge.replace("_", " ")}${d.provenance.external_tools === "none" ? "" : `; external tool output: ${d.provenance.external_tools.replace("_", " ")}`}.\n`,
    `Analyzer: ${d.analyzer.version ?? "not recorded"}; build commit ${d.analyzer.build_commit ?? "not recorded"}${d.analyzer.image ? ` (image \`${d.analyzer.image}\`)` : ""}.\n`,
    `**Analysis coverage: ${d.coverage.status.toUpperCase().replace("_", " ")}** — ${d.coverage.solidity_files} Solidity files${d.coverage.contracts !== null ? `, ${d.coverage.contracts} contracts, ${d.coverage.functions} functions analysed` : ""}.${d.coverage.status === "complete" ? "" : " This is NOT a complete investigation of the snapshot."}\n`
      + (d.coverage.problems.length ? d.coverage.problems.map((p) => `- ${p}`).join("\n") + "\n" : "")
      + (renderCoverageMarkdown(d.coverage) ? renderCoverageMarkdown(d.coverage) + "\n" : "")
      + (d.coverage.external_tools?.length ? d.coverage.external_tools.map((t) => t.status === "completed"
        ? `External tool: **${t.generator}** completed (solc ${t.solc_version}): ${t.leads} leads, ${t.informational_detections} informational detections counted, not stored.`
        : `External tool: **slither ${t.pinned_version} ABSTAINED** (${t.code}): ${t.detail}`).join("\n") + "\n" : ""),
    `Status counts (derived by the database view): ${Object.entries(d.summary).map(([k, v]) => `${k}=${v}`).join(", ") || "none"}.\n`,
    `Assessments: ${Object.entries(d.entries.reduce<Record<string, number>>((a, e) => ({ ...a, [e.assessment.verdict]: (a[e.assessment.verdict] ?? 0) + 1 }), {})).map(([k, v]) => `${k}=${v}`).join(", ") || "none"}. Refuted leads are listed with their counterexample, never dropped; nothing is confirmed without a human outcome.\n`, ...(d.bounty_scope ? [`**Bounty scope:** ${d.bounty_scope.programme}: ${d.bounty_scope.in_scope_files} files in scope (evidence ${d.bounty_scope.evidence}, sha256 \`${d.bounty_scope.evidence_sha256}\`). Leads: ${d.bounty_scope.in_scope_leads} in scope, ${d.bounty_scope.out_of_scope_leads} OUT OF SCOPE (not eligible bounty findings).\n`] : []), "## Leads\n"];
  if (!d.entries.length) o.push("_No leads were generated. That is NOT evidence that the code is free of vulnerabilities: it means only that this analyzer's patterns did not match (see coverage and limitations)._\n");
  const VERDICT: Record<DossierVerdict, string> = { withdrawn: "WITHDRAWN", reviewed: "REVIEWED", refuted: "REFUTED (executed counterexample)", weakened: "WEAKENED", supported_cross_family: "SUPPORTED by another analysis family (not confirmed)", corroborated_same_family: "CORROBORATED within the same analysis family (not independent)", supported_unknown_family: "SUPPORTED by an evaluator of unknown family (not independent)", open: "OPEN (undecided)" };
  const rel = (r: EvaluationRelation) => r === "cross-family" ? "another analysis family than the generator" : r === "same-family" ? "the SAME analysis family as the generator" : r === "abstention" ? "abstention" : "unknown analysis family";
  const ev = (x: DossierEvidence) => `- ${x.evaluator} (${x.analysis_family ?? "family not recorded"}; ${rel(x.relation)}): **${x.outcome}**${x.cited.length ? ` citing ${x.cited.map((c) => `\`${c.path}:${c.lines}\``).join(", ")}` : ""}. ${x.rationale.slice(0, 900)}`;
  d.entries.forEach((e, i) => {
    o.push(`### ${i + 1}. ${e.function} - ${e.class}: ${VERDICT[e.assessment.verdict]} (status: ${e.status})${e.scope_status === "out_of_scope" ? " — OUT OF BOUNTY SCOPE: not an eligible finding" : e.scope_status === "in_scope" ? " — in bounty scope" : ""}\n**Claim.** ${e.claim}\n`);
    o.push(`**Hypothesis.** **Generated by** ${e.origin.generator} (${e.origin.generator_kind}; analysis family ${e.origin.analysis_family ?? "not recorded"}${e.origin.method ? `, method ${e.origin.method}` : ""}). Cited code:`);
    for (const x of e.evidence) o.push(`- evidence (${x.role}) \`${x.path}:${x.lines}\`: \`${x.text.slice(0, 140)}\``);
    o.push(`\n**Supporting evidence.**` + (e.supporting_evidence.length ? "\n" + e.supporting_evidence.map(ev).join("\n") : " none"));
    o.push(`\n**Contradicting evidence.**` + (e.contradicting_evidence.length ? "\n" + e.contradicting_evidence.map(ev).join("\n") : " none"));
    o.push(`\n**Validators.**` + (e.validators.length ? "\n" + e.validators.map((v) => `- ${v.evaluator}: analysis family ${v.analysis_family ?? "not recorded"}${v.method ? `, method ${v.method}` : ""}; ${rel(v.relation)}; latest outcome **${v.outcome}**`).join("\n") : " none recorded"));
    o.push(`\n**Corroboration.** ${e.corroboration.cross_family} from another family, ${e.corroboration.same_family} from the same family${e.corroboration.unknown_family ? `, ${e.corroboration.unknown_family} from an unknown family` : ""}. ${e.corroboration.note}`);
    o.push(`\n**Provenance.** Claim ${e.provenance.claim.replace("_", " ")}; evaluations: ${e.provenance.evaluations.map((x) => `${x.evaluator} ${x.outcome} (${x.recorded_by.replace("_", " ")})`).join(", ") || "none"}.`);
    o.push(`\n**Reproduction.** ${e.reproduction === "none" ? "none" : e.reproduction.map((r) => `${r.evaluator}: **${r.outcome}**. ${r.rationale.slice(0, 400)}`).join("; ")}`);
    o.push(`\n**Assessment.** ${e.assessment.text}`);
    o.push(`\n**Uncertainty and limitations.**\n` + e.uncertainty.map((u) => `- ${u}`).join("\n"));
    o.push(`\n**Required checks.** ${(e.required_checks as string[]).join("; ")}\n**Alternative explanations.** ${(e.alternative_explanations as string[]).join("; ")}\nHuman review: ${e.human_review}.\n`);
  });
  const shared = d.investigations.filter((i) => i.contributions.length > 1);
  if (shared.length) {
    o.push(`## Investigations (shared lead identity)\n`);
    o.push(`${d.investigation_summary.hypotheses} hypotheses are ${d.investigation_summary.investigations} investigations: ${shared.length} lead(s) were reported by more than one hypothesis and are counted ONCE. Each engine's claim and evidence stays separate; agreement between generators is independent generation, not validation.\n`);
    for (const i of shared) {
      o.push(`### ${i.anchor ? `${i.anchor.contract}${i.anchor.function ? `.${i.anchor.function}` : ""} - ${i.anchor.class}` : i.lead_key} (lead key \`${i.lead_key.slice(0, 16)}…\`): ${i.assessment.replace(/_/g, " ").toUpperCase()}`);
      for (const c of i.contributions) o.push(`- **${c.generator}** (${c.analysis_family ?? "family not recorded"}), hypothesis \`${c.hypothesis_id}\`: cites ${c.evidence.map((e) => `\`${e.path}:${e.lines}\``).join(", ")}; evaluations: ${c.evaluations.map((e) => `${e.evaluator} **${e.outcome}** (${e.relation} to its generator; ${e.relation_to_investigation} to the investigation)`).join("; ") || "none"}`);
      o.push(`Corroboration at the investigation level: ${i.corroboration.cross_family} from another family than every generator, ${i.corroboration.same_family} sharing a family with a generator.`);
      if (i.contradictions.length) o.push(`**Contradictions (${i.contradictions.length}, both sides kept):**\n` + i.contradictions.map((c) => `- ${c.kind.replace(/_/g, " ")}: ${c.note}`).join("\n"));
      o.push("");
    }
  }
  if (d.findings?.investigations.length) o.push(renderFindingsMarkdown(d.findings));
  o.push("## Architecture (protocol model P1-P3)\n");
  if (!d.architecture.available) o.push(`Not available: ${d.architecture.reason}.\n`);
  else {
    o.push(`Model \`${d.architecture.model_sha256}\` (${d.architecture.builder}). Every item cites code; P1 covers components, entry points, writes and external calls; P2 adds state-variable roles with their basis and strength; P3 adds who holds and can change authority, which checks are caller-side, cross-contract and proxy boundaries, initialisation controls and unresolved paths. A check is described, never certified. No assets or value flows yet.\n`);
    for (const c of d.architecture.components) {
      o.push(`### ${c.id} (${c.kind}, \`${c.file}:${c.lines}\`)`);
      const classified = c.state_roles.filter((v) => v.status !== "unclassified");
      if (classified.length) o.push("State variables: " + classified.map((v) => `\`${v.variable}\` [${v.status}] ${v.roles.join("; ")}`).join(" · "));
      const unc = c.state_roles.filter((v) => v.status === "unclassified").map((v) => v.variable);
      if (unc.length) o.push(`Unclassified state variables (kept for investigation): ${unc.map((x) => `\`${x}\``).join(", ")}`);
      const au = c.authority;
      if (au) {
        for (const r of au.roles) o.push(`- authority \`${r.variable}\` (${r.strength}, ${r.holder}${r.held_by ? `, held by ${r.held_by}` : ""}), transfer: ${r.transfer}${r.writers.length ? `; writers: ${r.writers.join("; ")}` : ""}`);
        for (const [label, xs] of [["Open authority writes", au.open_authority_writes], ["Callee-side checks (not a check on this function's caller)", au.callee_side_checks], ["Cross-contract authority paths", au.factory_paths], ["Proxy boundaries", au.proxy], ["Initialisation controls", au.initialisers], ["Trust assumptions", au.assumptions], ["Unresolved authority", au.unresolved]] as const)
          if (xs.length) o.push(`**${label}:** ` + xs.join(" · "));
      }
      for (const f of c.entry_points) o.push(`- \`${f.fn}\` ${f.guarded ? "caller-guarded" : "**no caller guard**"}${f.writes.length ? `; writes ${f.writes.join(", ")}` : ""}${f.external_calls.length ? `; calls ${f.external_calls.map((x) => `${x.kind} ${x.to}${x.resolved_callee ? ` -> ${x.resolved_callee}` : ""} (target from ${x.target_provenance ?? "n/a"}, \`${x.at}\`)`).join("; ")}` : ""}${f.unresolved_calls.length ? `; **unresolved:** ${f.unresolved_calls.map((x) => `${x.name} (\`${x.at}\`)`).join(", ")}` : ""}`);
      o.push("");
    }
    if (d.architecture.unknowns.length) o.push(`Not modelled (${d.architecture.unknowns.length}): ` + d.architecture.unknowns.slice(0, 20).map((u) => `\`${u.at}\` ${u.what}`).join("; ") + (d.architecture.unknowns.length > 20 ? "; ..." : "") + "\n");
  }
  if (d.shared_model) o.push(d.shared_model.read === "by_hash"
    ? `## Shared protocol model\n\nRead by hash \`${d.shared_model.sha256}\` (base \`${d.shared_model.base_sha256}\`), re-hashed on read. Section status (parsed is what was read as written, derived is what a rule computed; neither means understood): ${Object.entries(d.shared_model.sections).map(([k, v]) => `${k}=${v}`).join(", ")}. ${d.shared_model.unresolved_imports} unresolved imports; ${d.shared_model.unresolved_questions} open questions.\n${d.shared_model.not_computed.map((n) => `- NOT COMPUTED \`${n.section}\`: ${n.reason}`).join("\n")}\n`
    : `## Shared protocol model\n\nNot available: ${d.shared_model.reason}.\n`);
  o.push("## Limitations\n" + d.limitations.map((l) => `- ${l}`).join("\n") + "\n");
  return o.join("\n");
}

/** The structural map, now a PROJECTION of the protocol model (P1): one derivation, kept in the step output for compatibility. Metadata only. */
export function buildStructuralMap(sources: ReadonlyArray<{ path: string; text: string }>) {
  const { model } = buildProtocolModel(sources); const ix = new ProgramIndex(sources);
  const contracts = model.components.map((c) => ({
    name: c.id, kind: c.kind, file: c.file, bases: ix.contracts.get(c.id)?.bases ?? [], lines: [c.evidence.lineStart, c.evidence.lineEnd],
    state_variables: c.stateVariables.map((v) => ({ name: v.name, type: v.type, constant: v.constant, immutable: v.immutable })),
    functions: model.functions.filter((f) => f.component === c.id).map((f) => {
      const calls = reachableCalls(model, f.id).filter((e) => e.kind !== "unresolved");
      return {
        name: f.name, kind: f.kind, visibility: f.visibility, mutability: f.mutability, modifiers: f.modifiers, lines: [f.evidence.lineStart, f.evidence.lineEnd], declared_in: f.declaredIn,
        entry_point: f.entryPoint, caller_guarded: f.callerGuarded, external_calls: calls.length,
        low_level_calls: [...new Set(calls.map((e) => e.kind).filter((k) => k !== "external"))], state_writes: f.stateWrites,
        unresolved_calls: reachableCalls(model, f.id).filter((e) => e.kind === "unresolved").length,
      };
    }),
  }));
  return { contracts, problems: ix.problems, protocol_model_schema: model.schema };
}

/**
 * The specialists' hypotheses a challenge stage must challenge, rebuilt ONLY from stored records: the ids the producing step recorded
 * (`hypothesis_ids`), each hypothesis row and its evidence links, and the canonical finding payload the step output references
 * (`finding_payloads`, re-hashed on read). The analyzer is never re-run and nothing is matched by claim text. An id that is not a
 * specialist hypothesis of this snapshot is an integrity error (the step fails). A hypothesis whose payload is missing or does not describe
 * it is returned with `unresolved` set, so the challenge records it as inconclusive with the reason instead of skipping it.
 */
export async function storedHypothesesFromRecords(pool: Pick<Pool, "query">, snapshotId: string, ids: readonly string[], payloads: Readonly<Record<string, unknown>> | null | undefined): Promise<StoredHypothesis[]> {
  const out: StoredHypothesis[] = [];
  for (const id of ids) {
    const h = (await pool.query<{ snapshot_id: string; family: string; claim: string; generator_id: string }>("SELECT snapshot_id, family, claim, generator_id FROM hypotheses WHERE id = $1", [id])).rows[0];
    if (!h || h.snapshot_id !== snapshotId || h.generator_id !== SPECIALIST_ID) throw new Error(`the producing step lists hypothesis ${id}, which is not a ${SPECIALIST_ID} hypothesis of snapshot ${snapshotId}; refusing to challenge`);
    const spanIds = (await pool.query<{ span_id: string }>("SELECT span_id FROM hypothesis_evidence WHERE hypothesis_id = $1 ORDER BY (role = 'primary') DESC, span_id", [id])).rows.map((x) => x.span_id);
    const cls = h.family.replace(/^solidity-/, "") as Finding["class"];
    const bare = { class: cls, contract: "", function: "", file: "", line: 0, claim: h.claim, rationale: "", requiredChecks: [], alternatives: [], spans: [], chain: [], assumptions: [], confidence: "low", detail: {} } as Finding;
    const unresolved = (why: string, sha?: string): void => { out.push({ id, finding: bare, spanIds, ...(sha ? { payloadSha256: sha } : {}), unresolved: why }); };
    const sha = payloads?.[id];
    if (typeof sha !== "string") { unresolved("no canonical finding payload is recorded for this hypothesis by the producing step, so its contract, function and location cannot be read from stored records"); continue; }
    const blob = (await pool.query<{ content: Buffer }>("SELECT content FROM research_blobs WHERE content_sha256 = $1", [sha])).rows[0];
    if (!blob) { unresolved(`the recorded finding payload ${sha} is not stored`, sha); continue; }
    if (sha256Hex(blob.content) !== sha) throw new Error(`the stored finding payload of hypothesis ${id} does not match its recorded hash`);
    let p: Partial<FindingPayload>;
    try { p = JSON.parse(blob.content.toString("utf8")) as Partial<FindingPayload>; } catch { unresolved("the recorded finding payload is not valid JSON", sha); continue; }
    if (p.schema !== FINDING_PAYLOAD_SCHEMA || p.hypothesis_id !== id || p.snapshot_id !== snapshotId || p.class !== cls || typeof p.contract !== "string" || typeof p.function !== "string" || typeof p.file !== "string" || typeof p.line !== "number") {
      unresolved(`the recorded finding payload does not describe this hypothesis (schema ${String(p.schema)}, hypothesis ${String(p.hypothesis_id)}, class ${String(p.class)})`, sha); continue;
    }
    out.push({ id, finding: { ...bare, contract: p.contract, function: p.function, file: p.file, line: p.line, detail: p.detail ?? {} }, spanIds, payloadSha256: sha });
  }
  return out;
}
