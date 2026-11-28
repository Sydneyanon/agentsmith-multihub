import type { Pool } from "pg";
import { DEPENDENCY_STEP_KEY, DEPENDENCY_SWITCH, type DependencyManifest } from "./acquisition/dependencies.js";
import { dependencyManifestOfRun } from "./acquisition/dependency-step.js";
import { ACQUIRE_STEP_KEY } from "./acquisition/step.js";
import { ANALYZE_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY, SLITHER_STEP_KEY } from "./analysis/solidity/keys.js";
import { leadContinuityOfSnapshot, type ContinuityReport, type IdentityDecision, type Investigation } from "./analysis/solidity/lead-identity.js";
import { buildDossier, type Dossier, type DossierEntry } from "./analysis/solidity/pipeline.js";
import { readSharedModelOfRun, SECTION_KEYS, type Epistemic, type SharedProtocolModel } from "./analysis/solidity/shared-model.js";
import { apexShadowOfRun } from "./apex/shadow-record.js";
import { APEX_SHADOW_LABEL, APEX_SHADOW_STEP_KEY } from "./apex/shadow-target.js";
import { availability, CAPABILITIES } from "./engine/capabilities.js";
import { ResearchStore } from "./research-state.js";

/**
 * Coordination view of ONE research run (development only): the shared protocol model, which engine consumed it, the shared
 * investigations, the dependencies and honest operational state labels. Read-only, behind the operator token like every /v1 route.
 *
 * Rules kept here:
 *  - everything is read from stored records at request time (step rows and outputs, content-addressed blobs re-hashed on read, audit
 *    events, hypotheses and evaluations). Nothing is cached, estimated or defaulted. Where no record exists the value is the literal
 *    `not_recorded` with the reason; there are no percentages;
 *  - an engine whose stage exists in the code but has no finished step in this run reads `did_not_run`, never operational;
 *  - an evaluator that shares an analysis family with a contributing generator is SAME-FAMILY CORROBORATION. The word "confirmation" is
 *    never applied to anything but a human outcome, and no record here is one;
 *  - the APEX shadow is a measurement. Nothing it recorded is listed as evidence; a hypothesis or evaluation attributed to its step
 *    would be excluded and counted as an integrity problem.
 */
export const COORDINATION_VERSION = "run-coordination/1";
type Row = Record<string, any>;
const iso = (v: unknown): string | null => { if (v === null || v === undefined) return null; const d = v instanceof Date ? v : new Date(String(v)); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const NOT_RECORDED = "not_recorded" as const;

// ------------------------------------------------------------------------------------------------------------ the shared model
export type ModelSectionView = { key: string; status: "computed" | "not_computed"; epistemic: Epistemic | null; provenance: { analysis: string; version: string; method: string } | null; note: string | null; reason: string | null;
  /** facts held by this section itself, by their own epistemic status; null when the section's facts live in the base model (named in `in_base`) */
  facts: Record<Epistemic, number> | null; in_base: string[] };
export type SharedModelView =
  | { recorded: false; reason: string }
  | { recorded: true; available: false; sha256: string | null; reason: string }
  | { recorded: true; available: true; sha256: string; base_sha256: string; schema: string; builder: string; verified_on_read: "re-hashed on read";
      repository: string; snapshot: { id: string | null; commit_sha: string; manifest_sha256: string; matches_sealed_snapshot: boolean }; created_at: string | null; built_by: string; derived_by: "api" | "worker";
      inputs: number; dependency_manifest_digest: string | null;
      sections: ModelSectionView[]; not_computed: Array<{ section: string; reason: string }>;
      fact_counts: Record<Epistemic, number>; fact_provenance: string };

const emptyCounts = (): Record<Epistemic, number> => ({ parsed: 0, derived: 0, verified: 0, unknown: 0 });
/** Every array of facts (objects with their own `epistemic` and `at`) directly inside a computed section, counted by status. */
function sectionFacts(section: Record<string, unknown>): Record<Epistemic, number> | null {
  const counts = emptyCounts(); let any = false;
  for (const v of Object.values(section)) {
    if (!Array.isArray(v)) continue;
    for (const f of v) if (f && typeof f === "object" && typeof (f as { epistemic?: unknown }).epistemic === "string" && Array.isArray((f as { at?: unknown }).at)) { const e = (f as { epistemic: Epistemic }).epistemic; if (e in counts) { counts[e] += 1; any = true; } }
  }
  return any ? counts : null;
}
export function sharedModelView(doc: SharedProtocolModel, sha256: string, base_sha256: string, ctx: { snapshotId: string | null; sealed: { commit_sha: string; manifest_sha256: string; repository: string } | null; created_at: string | null; derived_by: "api" | "worker" }): Extract<SharedModelView, { available: true }> {
  const sections: ModelSectionView[] = []; const not_computed: Array<{ section: string; reason: string }> = []; const total = emptyCounts();
  for (const key of SECTION_KEYS) {
    const s = doc.sections[key] as Record<string, unknown> & { status: string };
    if (s.status !== "computed") { sections.push({ key, status: "not_computed", epistemic: null, provenance: null, note: null, reason: String(s["reason"] ?? ""), facts: null, in_base: [] }); not_computed.push({ section: key, reason: String(s["reason"] ?? "") }); continue; }
    const facts = sectionFacts(s); if (facts) for (const e of Object.keys(total) as Epistemic[]) total[e] += facts[e];
    const p = s["provenance"] as { analysis: string; version: string; method: string };
    sections.push({ key, status: "computed", epistemic: s["epistemic"] as Epistemic, provenance: { analysis: p.analysis, version: p.version, method: p.method }, note: String(s["note"] ?? ""), reason: null, facts, in_base: Array.isArray(s["in_base"]) ? (s["in_base"] as string[]) : [] });
    for (const [name, nested] of Object.entries(s)) if (nested && typeof nested === "object" && !Array.isArray(nested) && (nested as { status?: unknown }).status === "not_computed") not_computed.push({ section: `${key}.${name}`, reason: String((nested as { reason?: unknown }).reason ?? "") });
    const ds = s["dependency_set"] as { status?: string; acquired?: unknown[] } | undefined;
    if (key === "external_dependencies" && ds?.status === "computed") total.verified += (ds.acquired ?? []).length; // the only `verified` facts: content identity of acquired dependencies
  }
  return { recorded: true, available: true, sha256, base_sha256, schema: doc.schema, builder: doc.builder, verified_on_read: "re-hashed on read", repository: doc.snapshot.repository,
    snapshot: { id: ctx.snapshotId, commit_sha: doc.snapshot.commit_sha, manifest_sha256: doc.snapshot.manifest_sha256, matches_sealed_snapshot: !!ctx.sealed && ctx.sealed.commit_sha === doc.snapshot.commit_sha && ctx.sealed.manifest_sha256 === doc.snapshot.manifest_sha256 && ctx.sealed.repository.toLowerCase() === doc.snapshot.repository.toLowerCase() },
    created_at: ctx.created_at, built_by: "analyze_structure", derived_by: ctx.derived_by, inputs: doc.inputs.length, dependency_manifest_digest: doc.dependency_manifest_digest, sections, not_computed, fact_counts: total,
    fact_provenance: `every fact carries its own status and the file:line it was read from; the ${doc.inputs.length} input files are listed once with their content hashes. "parsed" is what was read as written, "derived" what a rule computed, "verified" only the content identity of acquired dependencies, "unknown" an open question. None of them means understood.` };
}

// ------------------------------------------------------------------------------------------------------------ engine consumption
export type EngineRun = "did_not_run" | "queued" | "running" | "completed" | "abstained" | "refused" | "failed";
export type EngineView = {
  id: "structural_analysis" | "slither" | "challenge" | "dossier" | "apex_shadow"; label: string; step_key: string;
  in_run: boolean; ran: EngineRun; ran_basis: string;
  model: { relation: "builds" | "reads"; consumed_sha256: string | null | typeof NOT_RECORDED;
    /** true: the hash it recorded is the run's shared model (and, where it checks inputs, every input matched); false: it is not; not_recorded: nothing to compare */
    matches_sealed_model: boolean | typeof NOT_RECORDED; detail: string };
  result: string; limitations: string[]; basis: "api_derived" | "worker_reported" | typeof NOT_RECORDED; source: string;
};
const capLimits = (id: string): string[] => CAPABILITIES.find((c) => c.id === id)?.profile.limitations.map((l) => `declared (capability registry): ${l}`) ?? [];

function runState(step: Row | undefined): { ran: EngineRun; basis: string } {
  if (!step) return { ran: "did_not_run", basis: "did not run: this run was created without this stage (no workflow step)" };
  if (step.status === "succeeded") return { ran: "completed", basis: `step succeeded at ${iso(step.completed_at)}` };
  if (step.status === "failed") return { ran: "failed", basis: `step failed at ${iso(step.completed_at)} after attempt ${step.attempt}` };
  if (step.status === "running") return { ran: "running", basis: step.lease_live ? `running under a live lease held by ${step.lease_owner}` : "marked running, but its lease has expired: no worker is running it" };
  return { ran: "did_not_run", basis: step.status === "queued" ? "did not run: the step is queued and no worker has completed it" : `did not run: step status ${step.status}` };
}

// ------------------------------------------------------------------------------------------------------------ investigations
export type EvidenceRecord = { hypothesis_id: string; generator: string; evaluator: string; analysis_family: string | null; outcome: string; relation_to_generator: string; relation_to_investigation: string; label: string; rationale: string; cited: Array<{ path: string; lines: string }> };
export type InvestigationView = {
  investigation_id: string; lead_key: string; key_scheme: string; identity_status: Investigation["identity"]["status"];
  anchor: Investigation["anchor"]; mechanism: string[]; contract_scope: string; pointers: Investigation["identity"]["pointers"];
  engines: Array<{ hypothesis_id: string; generator: string; analysis_family: string | null; method: string | null; produced_by_step: string | null; claim: string; cites: Array<{ path: string; lines: string; role: string }>; claim_provenance: string }>;
  analysis_families: string[]; independent_generation: boolean;
  evidence: { supporting: EvidenceRecord[]; contradicting: EvidenceRecord[]; other: EvidenceRecord[] };
  evaluation_status: Investigation["assessment"];
  independence: { label: string; same_family: number; cross_family: number; unknown_family: number; note: string };
  uncertainty: string[]; unresolved_questions: string[];
  relationships: Investigation["relationships"]; decisions: IdentityDecision[]; contradictions: number; note: string;
};
const RELATION_LABEL: Record<string, string> = {
  "same-family": "same-family corroboration (NOT independent)", "cross-family": "another analysis family (support, NOT confirmation)",
  "unknown-family": "analysis family not recorded (does not count as independent)", abstention: "abstention: no independent validator for this class",
};
/**
 * Shapes the dossier's investigations for the hub. Pure. Evidence comes ONLY from recorded evaluations of hypotheses; anything
 * attributed to the APEX shadow step is excluded and returned separately (there should never be any).
 */
export function investigationViews(d: Pick<Dossier, "investigations" | "entries">, questions: ReadonlyArray<{ question: string; about: string; file: string | null }>): { items: InvestigationView[]; excluded_apex: Array<{ hypothesis_id: string; reason: string }> } {
  const entries = new Map<string, DossierEntry>(d.entries.map((e) => [e.hypothesis_id, e]));
  const excluded: Array<{ hypothesis_id: string; reason: string }> = [];
  const isApex = (c: { produced_by_step: string | null; generator: string }) => c.produced_by_step === APEX_SHADOW_STEP_KEY || /^apex/i.test(c.generator);
  const items: InvestigationView[] = [];
  for (const i of d.investigations) {
    const contributions = i.contributions.filter((c) => { if (!isApex(c)) return true; excluded.push({ hypothesis_id: c.hypothesis_id, reason: `attributed to ${c.produced_by_step ?? c.generator}: ${APEX_SHADOW_LABEL}; never listed as a lead or as evidence` }); return false; });
    if (!contributions.length) continue;
    const ev: InvestigationView["evidence"] = { supporting: [], contradicting: [], other: [] };
    for (const c of contributions) for (const e of c.evaluations) {
      if (/^apex/i.test(e.evaluator)) { excluded.push({ hypothesis_id: c.hypothesis_id, reason: `an evaluation by ${e.evaluator}: ${APEX_SHADOW_LABEL}; never eligible evidence` }); continue; }
      const entry = entries.get(c.hypothesis_id);
      const cited = [...(entry?.supporting_evidence ?? []), ...(entry?.contradicting_evidence ?? [])].find((x) => e.evaluator.startsWith(`${x.evaluator}@`) && x.outcome === e.outcome)?.cited ?? [];
      const rec: EvidenceRecord = { hypothesis_id: c.hypothesis_id, generator: c.generator, evaluator: e.evaluator, analysis_family: e.analysis_family, outcome: e.outcome, relation_to_generator: e.relation, relation_to_investigation: e.relation_to_investigation,
        label: RELATION_LABEL[e.relation_to_investigation] ?? e.relation_to_investigation, rationale: e.rationale, cited };
      (e.outcome === "supports" ? ev.supporting : e.outcome === "contradicts" || e.outcome === "weakens" ? ev.contradicting : ev.other).push(rec);
    }
    const c = i.corroboration;
    const label = c.cross_family > 0 ? "supported by another analysis family than every contributing generator: support, NOT confirmation" : c.same_family > 0 ? "same-family corroboration only: NOT independent" : c.unknown_family > 0 ? "supported by an evaluator of unrecorded family: does not count as independent" : "no supporting evaluation recorded";
    const uncertainty = [...new Set([...contributions.flatMap((x) => entries.get(x.hypothesis_id)?.uncertainty ?? []), ...i.identity.unresolved_reasons.map((r) => `identity: ${r}`), ...i.relationships.filter((r) => r.relationship === "uncertain").map((r) => `identity: ${r.reason}`),
      ...(i.identity.status === "legacy" ? ["identity: recorded under key scheme 1 (file-based); whether the grouped hypotheses are one issue is not established"] : [])])];
    const files = new Set([i.anchor?.file, ...i.identity.pointers.map((p) => p.file)].filter((x): x is string => !!x));
    const about = questions.filter((q) => (q.file && files.has(q.file)) || (i.anchor && (q.about === i.anchor.contract || files.has(q.about))));
    items.push({
      investigation_id: i.investigation_id, lead_key: i.lead_key, key_scheme: i.key_scheme, identity_status: i.identity.status, anchor: i.anchor, mechanism: i.identity.mechanism, contract_scope: i.identity.contract_scope, pointers: i.identity.pointers,
      engines: contributions.map((x) => ({ hypothesis_id: x.hypothesis_id, generator: x.generator, analysis_family: x.analysis_family, method: x.method, produced_by_step: x.produced_by_step, claim: x.claim.slice(0, 700), cites: x.evidence, claim_provenance: entries.get(x.hypothesis_id)?.provenance.claim ?? NOT_RECORDED })),
      analysis_families: i.generator_families, independent_generation: i.independent_generation, evidence: ev, evaluation_status: i.assessment,
      independence: { label, same_family: c.same_family, cross_family: c.cross_family, unknown_family: c.unknown_family,
        note: `${i.independent_generation ? "Generators of different analysis families reported this on their own: independent GENERATION, not validation. " : ""}An evaluator that shares a family with any contributing generator is counted as same-family. Nothing is confirmed without a human outcome, and none is recorded.` },
      uncertainty, unresolved_questions: about.slice(0, 12).map((q) => q.question), relationships: i.relationships, decisions: i.decisions, contradictions: i.contradictions.length, note: i.note,
    });
  }
  return { items, excluded_apex: excluded };
}

// ------------------------------------------------------------------------------------------------------------ dependencies
export type DependencyView = {
  name: string; type: "git_submodule" | "npm_package"; parent: string; pinned: string | null; pin_established_by: string | null;
  status: "acquired" | "refused" | "not_acquired"; refusal_code: string | null; refusal_reason: string | null;
  hash: string | null; provenance: string;
  affected: { analysis: string; compilation: string; unresolved_imports: number };
};
export function dependencyViews(m: DependencyManifest, imports: ReadonlyArray<{ resolution: string; dependency: string | null }> | null, compiler: { ran: EngineRun; abstention: { code: string; detail: string } | null; provided: string[] | null }): DependencyView[] {
  const unresolved = (key: string) => (imports ?? []).filter((i) => i.resolution === "unresolved" && i.dependency === key).length;
  const used = (key: string) => (imports ?? []).filter((i) => i.resolution === "dependency" && i.dependency === key).length;
  const analysis = (key: string, acquired: boolean) => imports === null ? "not recorded: no import facts (no shared model)" : acquired ? (used(key) ? `${used(key)} import statement(s) of analysed sources resolve into it; its code is available to read, and is NOT itself analysed for leads` : "acquired; no analysed source imports it")
    : unresolved(key) ? `AFFECTED: ${unresolved(key)} import statement(s) of analysed sources could not be resolved; the code behind them was not read` : "no analysed source imports it; the dependency itself was not read";
  const compilation = (key: string, acquired: boolean) => compiler.ran === "did_not_run" ? "not recorded: no compiler-based stage ran in this run"
    : compiler.abstention ? (compiler.abstention.code === "dependency_unavailable" ? (acquired ? "the compiler stage abstained because OTHER dependencies are unavailable; nothing was compiled" : unresolved(key) ? "AFFECTED: the compiler stage abstained (dependency_unavailable); nothing was compiled" : "the compiler stage abstained (dependency_unavailable) for other dependencies; nothing was compiled") : `the compiler stage abstained (${compiler.abstention.code}); nothing was compiled`)
    : acquired ? (compiler.provided?.includes(key) ? "its Solidity files were written to the compiler's private working directory (worker-reported)" : "not recorded as provided to the compiler") : unresolved(key) ? "AFFECTED: imports behind it were unresolved when the compiler stage ran" : "not imported by an analysed source";
  const out: DependencyView[] = [];
  for (const d of m.dependencies) {
    const acquired = d.status === "acquired";
    out.push({ name: d.path, type: "git_submodule", parent: `${d.parent.repository}@${d.parent.commit_sha} (${d.parent.path_in_parent}, depth ${d.depth})`, pinned: d.pinned_commit, pin_established_by: d.pin_established_by,
      status: acquired ? "acquired" : "refused", refusal_code: acquired ? null : d.status, refusal_reason: acquired ? null : d.reason,
      hash: acquired ? `tree ${d.tree_sha}; file manifest sha256 ${d.manifest_sha256}; ${d.file_count} files${d.completeness === "partial" ? " (partial)" : ""}` : null,
      provenance: acquired ? `${d.repository} at the commit the parent tree's gitlink holds; its own sealed snapshot ${d.snapshot_id}; stored bytes checked against the git objects of that commit` : `declared URL ${d.declared_url ?? "none"}; ${d.pinned_commit ? "pinned by the parent tree's gitlink" : "no pin"}; nothing was fetched`,
      affected: { analysis: analysis(d.path, acquired), compilation: compilation(d.path, acquired), unresolved_imports: unresolved(d.path) } });
  }
  for (const p of m.packages) {
    const key = `node_modules/${p.name}`;
    out.push({ name: p.name, type: "npm_package", parent: `${m.parent.repository}@${m.parent.commit_sha} (package.json)`, pinned: p.version, pin_established_by: p.pin_established_by, status: "not_acquired", refusal_code: p.status === "pinned_not_acquired" ? "package_not_acquired" : "package_unpinned", refusal_reason: p.reason,
      hash: p.integrity ? `lockfile integrity ${p.integrity} (declared; the package was never downloaded, so it was never checked)` : null, provenance: `package.json range ${p.declared_range ?? "none"}${p.resolved ? `; lockfile resolves ${p.resolved}` : ""}; packages are never fetched`,
      affected: { analysis: analysis(key, false), compilation: compilation(key, false), unresolved_imports: unresolved(key) } });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------ operational states
export type StateValue = "yes" | "no" | "not_recorded" | "not_applicable";
export type StateLabel = { value: StateValue; evidence: string };
export const STATE_KEYS = ["implemented", "tested", "integrated", "available", "executed", "independently_validated", "production_deployed"] as const;
export type StateKey = (typeof STATE_KEYS)[number];
export type ComponentStates = { id: string; label: string; labels: Record<StateKey, StateLabel> };
export const STATE_RULES: Record<StateKey, string> = {
  implemented: "the running build registers the stage (step key) or declares the capability; says nothing about whether it works",
  tested: "a stored record of a test run for this build. None is stored, so this reads `not recorded` here whatever the repository's test suite contains",
  integrated: "at least one workflow run was created with the stage (workflow_steps)",
  available: "the switch or the pinned tool is present in the API process environment (a worker's own environment decides what it claims)",
  executed: "a step of the stage succeeded, with the count; in this run and in this database",
  independently_validated: "recorded evaluations of this engine's leads by ANOTHER analysis family; a capability with no such record reads `not recorded`. Never implied by execution",
  production_deployed: "the label of the API process answering this request (HUB_DATA_KIND); only a process labelled production says yes",
};

/** Per generator, in ONE run: its leads by what the latest evaluations of other analysis families say (0016 `hypothesis_independence`). */
export type IndependenceCounts = { leads: number; /** supported by another family, not contradicted */ supported: number; /** supported by another family AND contradicted */ disputed: number; /** contradicted, with no support from another family */ contradicted: number; same_family_only: number };
/**
 * `independently validated` for a lead-producing engine. YES needs at least one lead of this run that another analysis family SUPPORTS
 * and nobody contradicts. A contradiction, a dispute, same-family corroboration or an evaluation of any other outcome never gives a yes.
 * The outcomes are always shown, and a yes is about those leads, not about the engine in general.
 */
export function independenceLabel(generatorId: string, c: IndependenceCounts | null): StateLabel {
  if (!c || c.leads === 0) return { value: "not_recorded", evidence: `${generatorId} has no lead in this run, so nothing of it was evaluated here` };
  const outcomes = `of ${c.leads} lead(s) of ${generatorId} in this run (latest evaluation per evaluator): ${c.supported} supported by another analysis family and not contradicted, ${c.disputed} supported by another family but also contradicted, ${c.contradicted} contradicted, ${c.same_family_only} with same-family corroboration only, ${c.leads - c.supported - c.disputed - c.contradicted - c.same_family_only} with neither`;
  return c.supported > 0 ? { value: "yes", evidence: `${outcomes}. The yes is for the ${c.supported} supported lead(s) only: it does not validate the engine in general, and support is not confirmation` }
    : { value: "no", evidence: `${outcomes}. A contradiction is not validation, and same-family corroboration is not independent` };
}

// ------------------------------------------------------------------------------------------------------------ the document
export async function runCoordination(pool: Pool, runId: string, opts: { env?: Record<string, string | undefined>; dataKind?: string } = {}): Promise<Record<string, unknown> | null> {
  const env = opts.env ?? process.env; const dataKind = opts.dataKind ?? "unlabelled";
  const run = (await pool.query<Row>("SELECT id, workflow_type, status, input, created_at, (SELECT now()) AS now FROM workflow_runs WHERE id = $1", [runId])).rows[0];
  if (!run) return null;
  const steps = (await pool.query<Row>(
    `SELECT id, step_key, status, attempt, input->>'scope' AS scope, completed_at, lease_owner, (status = 'running' AND lease_expires_at > now()) AS lease_live,
            (CASE WHEN jsonb_typeof(output->'leads') = 'array' THEN output - 'leads' ELSE output END) - 'structural_map' - 'finding_payloads' - 'hypothesis_ids' - 'lead_keys' - 'manifest' AS output
       FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence`, [runId])).rows;
  const step = (key: string) => steps.find((s) => s.step_key === key && (key !== SLITHER_STEP_KEY || s.scope === "repository_research"));
  const out = (key: string): Row => (step(key)?.status === "succeeded" ? step(key)!.output ?? {} : {});
  const snap = (await pool.query<Row>("SELECT id, repository, commit_sha, manifest_sha256, sealed_at FROM repo_snapshots WHERE workflow_run_id = $1 ORDER BY (acquisition_report ? 'dependency_of'), created_at DESC LIMIT 1", [runId])).rows[0] ?? null;

  // ---- 1. the shared protocol model (read by the hash the analysis step recorded; re-hashed)
  const ao = out(ANALYZE_STEP_KEY); const recordedSha = typeof ao.shared_model_sha256 === "string" ? ao.shared_model_sha256 : null;
  let doc: SharedProtocolModel | null = null; let shared_model: SharedModelView;
  if (!step(ANALYZE_STEP_KEY)) shared_model = { recorded: false, reason: "not recorded: this run has no structural-analysis stage" };
  else if (step(ANALYZE_STEP_KEY)!.status !== "succeeded") shared_model = { recorded: false, reason: `not recorded: the structural-analysis step is ${step(ANALYZE_STEP_KEY)!.status}` };
  else if (!recordedSha) shared_model = { recorded: false, reason: "not recorded: the analysis step recorded no shared protocol model (a build before the shared model)" };
  else {
    try {
      const r = await readSharedModelOfRun(pool, runId);
      if (!r.available) shared_model = { recorded: true, available: false, sha256: recordedSha, reason: r.reason };
      else { doc = r.doc; shared_model = sharedModelView(r.doc, r.sha256, r.base_sha256, { snapshotId: snap?.id ?? null, sealed: snap?.sealed_at ? { commit_sha: snap.commit_sha, manifest_sha256: snap.manifest_sha256, repository: snap.repository } : null, created_at: iso(step(ANALYZE_STEP_KEY)!.completed_at), derived_by: ao.derived_by === "api" ? "api" : "worker" }); }
    } catch (error) { shared_model = { recorded: true, available: false, sha256: recordedSha, reason: `REFUSED on read: ${error instanceof Error ? error.message.slice(0, 300) : "integrity error"}` }; }
  }

  // ---- 2. engine consumption
  const hashOf = (o: Row): string | null => (typeof o?.protocol_model?.sha256 === "string" ? o.protocol_model.sha256 : null);
  const reads = (key: string, o: Row, extra = ""): EngineView["model"] => {
    if (step(key)?.status !== "succeeded") return { relation: "reads", consumed_sha256: NOT_RECORDED, matches_sealed_model: NOT_RECORDED, detail: "not recorded: the stage has no finished step in this run" };
    const h = hashOf(o);
    if (!h) return { relation: "reads", consumed_sha256: NOT_RECORDED, matches_sealed_model: NOT_RECORDED, detail: recordedSha ? "the step recorded no model hash" : "no shared model is recorded for this run, so none could be read" };
    return { relation: "reads", consumed_sha256: h, matches_sealed_model: recordedSha !== null && h === recordedSha, detail: `${o.protocol_model.read === "by_hash" ? "read by hash, re-hashed on read" : String(o.protocol_model.read)}; used for: ${o.protocol_model.used_for ?? "not recorded"}${extra}` };
  };
  const basisOf = (o: Row, key: string): EngineView["basis"] => (step(key)?.status !== "succeeded" ? NOT_RECORDED : o.derived_by === "api" ? "api_derived" : "worker_reported");
  const engines: EngineView[] = [];
  { const s = runState(step(ANALYZE_STEP_KEY));
    engines.push({ id: "structural_analysis", label: "Structural Analysis", step_key: ANALYZE_STEP_KEY, in_run: !!step(ANALYZE_STEP_KEY), ran: s.ran, ran_basis: s.basis,
      model: s.ran !== "completed" ? { relation: "builds", consumed_sha256: NOT_RECORDED, matches_sealed_model: NOT_RECORDED, detail: "not recorded: no finished analysis step" }
        : { relation: "builds", consumed_sha256: recordedSha ?? NOT_RECORDED, matches_sealed_model: shared_model.recorded && shared_model.available ? shared_model.snapshot.matches_sealed_snapshot : NOT_RECORDED,
          detail: shared_model.recorded && shared_model.available ? `built once from the sealed snapshot and stored by hash; the model names commit ${shared_model.snapshot.commit_sha.slice(0, 12)} and manifest ${shared_model.snapshot.manifest_sha256.slice(0, 12)}, ${shared_model.snapshot.matches_sealed_snapshot ? "which ARE the sealed snapshot's" : "which are NOT the sealed snapshot's"}` : shared_model.reason },
      result: s.ran === "completed" ? `${ao.hypotheses ?? "?"} leads, ${ao.contracts ?? "?"} contracts, ${ao.functions ?? "?"} functions; ${Array.isArray(ao.problems) ? ao.problems.length : "?"} parser problems` : s.ran.replace(/_/g, " "),
      limitations: [...capLimits("solidity-structural-specialists"), ...(shared_model.recorded && shared_model.available ? shared_model.not_computed.map((n) => `not computed: ${n.section} (${n.reason})`) : []), ...(Array.isArray(ao.problems) ? (ao.problems as string[]).slice(0, 10).map((p) => `recorded problem: ${p}`) : [])],
      basis: basisOf(ao, ANALYZE_STEP_KEY), source: "workflow_steps analyze_structure (output) and the stored model blob" }); }
  { const so = out(SLITHER_STEP_KEY); const st = step(SLITHER_STEP_KEY); const s = runState(st);
    const ran: EngineRun = s.ran === "completed" ? (so.status === "abstained" ? "abstained" : "completed") : s.ran;
    engines.push({ id: "slither", label: "Slither", step_key: SLITHER_STEP_KEY, in_run: !!st, ran, ran_basis: ran === "abstained" ? `${s.basis}; the tool ABSTAINED (${so.abstention?.code ?? "?"})` : s.basis,
      model: reads(SLITHER_STEP_KEY, so, so.dependencies ? `; dependency manifest ${String(so.dependencies.manifest_digest).slice(0, 12)}…, ${so.dependencies.unresolved_imports} unresolved imports` : ""),
      result: ran === "completed" ? `${so.generator}: ${Object.values((so.leads_by_class ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0)} leads recorded, ${so.informational_detections ?? 0} informational detections counted, ${so.unanchored ?? 0} not anchored` : ran === "abstained" ? `abstained: ${String(so.abstention?.detail ?? "").slice(0, 300)}` : ran.replace(/_/g, " "),
      limitations: [...capLimits("slither"), ...(ran === "completed" || ran === "abstained" ? ["tool output is a claim by an external tool run on the worker (worker-reported), never evidence"] : []), ...(ran === "abstained" ? [`abstention (${so.abstention?.code}): no Slither lead is included; that is NOT evidence that Slither would find nothing`] : [])],
      basis: st?.status === "succeeded" ? "worker_reported" : NOT_RECORDED, source: "workflow_steps slither_scan (research scope) output" }); }
  { const co = out(CHALLENGE_STEP_KEY); const s = runState(step(CHALLENGE_STEP_KEY)); const pm = co.protocol_model as Row | undefined;
    engines.push({ id: "challenge", label: "Challenge (execution validators)", step_key: CHALLENGE_STEP_KEY, in_run: !!step(CHALLENGE_STEP_KEY), ran: s.ran, ran_basis: s.basis,
      model: reads(CHALLENGE_STEP_KEY, co, pm ? `; ${pm.inputs_checked ?? "?"} sealed sources checked against the model's inputs before anything was executed (a mismatch refuses the stage); ${pm.leads_on_modelled_functions ?? "?"} of ${pm.leads ?? "?"} challenged leads name a function the model knows` : ""),
      result: s.ran === "completed" ? `${co.leads ?? "?"} specialist leads challenged${co.slither ? `, ${co.slither.leads_challenged ?? 0} Slither leads` : ""}${typeof co.evaluations_recorded === "number" ? `; ${co.evaluations_recorded} evaluations recorded by the API` : "; evaluations recorded by the worker (count not recorded in the step output)"}${Array.isArray(co.unresolved) && co.unresolved.length ? `; ${co.unresolved.length} could not be turned back into a finding` : ""}` : s.ran.replace(/_/g, " "),
      limitations: [...capLimits("agentsmith-execution-validators"), "the validators share the specialists' parser family: their support is same-family corroboration, never independent confirmation"],
      basis: basisOf(co, CHALLENGE_STEP_KEY), source: "workflow_steps challenge_leads output" }); }
  { const d = out(DOSSIER_STEP_KEY); const s = runState(step(DOSSIER_STEP_KEY));
    engines.push({ id: "dossier", label: "Dossier", step_key: DOSSIER_STEP_KEY, in_run: !!step(DOSSIER_STEP_KEY), ran: s.ran, ran_basis: s.basis, model: reads(DOSSIER_STEP_KEY, d),
      result: s.ran === "completed" ? `${d.leads ?? "?"} investigations${d.hypotheses !== undefined ? ` from ${d.hypotheses} hypotheses` : ""}; content hash ${String(d.content_sha256 ?? "").slice(0, 12)}…; human review: ${d.human_review ?? "not recorded"}` : s.ran.replace(/_/g, " "),
      limitations: Array.isArray(d.limitations) ? (d.limitations as string[]).map((l) => `recorded by the dossier: ${l}`) : [], basis: basisOf(d, DOSSIER_STEP_KEY), source: "workflow_steps build_dossier output" }); }
  const sh = await apexShadowOfRun(pool, runId);
  { const st = step(APEX_SHADOW_STEP_KEY); const s = runState(st); const p = sh.record?.payload ?? null; const pm = p?.provenance?.protocol_model as Row | undefined;
    const ran: EngineRun = !st ? "did_not_run" : !p ? s.ran === "completed" ? "failed" : s.ran : p.status === "completed" ? "completed" : p.status === "refused" ? "refused" : "failed";
    const feats = Object.entries((p?.result?.abstentions_by_feature ?? {}) as Record<string, number>);
    engines.push({ id: "apex_shadow", label: "APEX shadow (measurement only)", step_key: APEX_SHADOW_STEP_KEY, in_run: !!st, ran,
      ran_basis: !st ? "did not run: APEX is off by default and exists only in a run created for the approved target with a recorded approval" : p ? `${s.basis}; shadow report ${p.status} (audit event #${sh.record!.audit_event_id})` : `${s.basis}; no shadow report is recorded`,
      model: !p ? { relation: "reads", consumed_sha256: NOT_RECORDED, matches_sealed_model: NOT_RECORDED, detail: "not recorded: no shadow report" }
        : !pm || typeof pm.sha256 !== "string" ? { relation: "reads", consumed_sha256: NOT_RECORDED, matches_sealed_model: NOT_RECORDED, detail: pm?.reason ? `the stage could not read a model: ${pm.reason}` : "the report records no model hash" }
        : { relation: "reads", consumed_sha256: pm.sha256, matches_sealed_model: recordedSha !== null && pm.sha256 === recordedSha && pm.inputs_matched === pm.inputs_total,
          detail: `read by hash, re-hashed on read; ${pm.inputs_matched} of ${pm.inputs_total} in-scope files are byte-for-byte the model's inputs${pm.gate_vs_model ? `; gate against the model's prediction: both ${JSON.stringify(pm.gate_vs_model.predicted_and_observed)}, gate only ${JSON.stringify(pm.gate_vs_model.observed_not_predicted)}, predicted only ${JSON.stringify(pm.gate_vs_model.predicted_not_observed)}` : ""}` },
      result: ran === "completed" ? `${APEX_SHADOW_LABEL}: ${p!.result.coverage?.contracts_explored?.numerator ?? "?"} of ${p!.result.coverage?.contracts_explored?.denominator ?? "?"} deployable in-scope contracts explored; ${p!.result.abstentions?.length ?? 0} abstentions; ${p!.result.would_be_hypotheses?.length ?? 0} unvalidated drafts, none stored as a hypothesis`
        : ran === "refused" ? `refused (${p!.refusal?.code}): ${String(p!.refusal?.reason ?? "").slice(0, 300)}` : ran === "failed" ? `shadow failure (not a run failure): ${p?.failure?.code ?? "no report"}` : ran.replace(/_/g, " "),
      limitations: [`${APEX_SHADOW_LABEL}: its output never enters the leads, the evaluations, the dossier or the outcome counts`, ...feats.map(([f, n]) => `fidelity gate abstained on ${f}: ${n} time(s) (recorded)`), ...(p?.result?.suppressions?.total ? [`${p.result.suppressions.total} counterexamples suppressed because an approximation lay on their path`] : [])],
      basis: p ? "worker_reported" : NOT_RECORDED, source: "workflow_steps apex_shadow and its shadow report (audit_events)" }); }
  const consumers = engines.filter((e) => typeof e.model.consumed_sha256 === "string" && e.model.consumed_sha256 !== NOT_RECORDED);
  const model_consistency = { recorded_model_sha256: recordedSha, consumers_recording_a_hash: consumers.map((e) => e.id), all_equal: recordedSha === null || !consumers.length ? NOT_RECORDED : consumers.every((e) => e.model.consumed_sha256 === recordedSha),
    note: recordedSha === null ? "not recorded: this run has no shared model" : "each consumer records the hash it read; equality with the analysis step's recorded hash is checked here from those records" };

  // ---- 3. shared investigations (from the dossier, which is rebuilt from stored records and fails closed)
  let investigations: Record<string, unknown>;
  const questions = doc && doc.sections.unresolved_questions.status === "computed" ? doc.sections.unresolved_questions.questions.map((q) => ({ question: q.question, about: q.about, file: q.at[0]?.file ?? null })) : [];
  if (!snap?.sealed_at) investigations = { available: false, reason: snap ? "not recorded: the snapshot is not sealed yet" : "not recorded: no snapshot" };
  else {
    try {
      const d = await buildDossier(pool, new ResearchStore(pool), snap.id);
      const v = investigationViews(d, questions);
      let continuity: ContinuityReport | null = null; let continuityNote: string | null = null;
      try { continuity = await leadContinuityOfSnapshot(pool, snap.id); } catch (error) { continuityNote = `not available: ${error instanceof Error ? error.message.slice(0, 200) : "error"}`; }
      const apexRows = (await pool.query<{ hypotheses: number; evaluations: number }>(
        `SELECT (SELECT count(*)::int FROM hypotheses h JOIN workflow_steps s ON s.id = h.produced_by_step_id WHERE h.workflow_run_id = $1 AND s.step_key = $2) AS hypotheses,
                (SELECT count(*)::int FROM hypothesis_evaluations e JOIN workflow_steps s ON s.id = e.produced_by_step_id WHERE e.workflow_run_id = $1 AND s.step_key = $2) AS evaluations`, [runId, APEX_SHADOW_STEP_KEY])).rows[0]!;
      investigations = { available: true, key_scheme: d.identity_resolution.key_scheme, resolver: d.identity_resolution.resolver, summary: d.investigation_summary, items: v.items.slice(0, 200), items_total: v.items.length,
        decisions: d.identity_resolution.decisions.slice(0, 300), decisions_total: d.identity_resolution.decisions.length, relationships_not_listed: d.identity_resolution.relationships_not_listed,
        continuity: continuity ?? { not_recorded: continuityNote ?? "no continuity record" },
        apex_shadow_exclusion: { hypotheses_by_the_shadow_step: apexRows.hypotheses, evaluations_by_the_shadow_step: apexRows.evaluations, excluded_here: v.excluded_apex,
          // review M7: excluded from the records BEFORE the investigations, corroboration, assessments, contradictions and summary were computed
          excluded_before_computing: d.apex_excluded ?? { hypotheses: 0, evaluations: 0, status_tainted: [] },
          note: `${APEX_SHADOW_LABEL}. Evidence below is recorded evaluations of hypotheses only; the shadow step wrote ${apexRows.hypotheses} hypotheses and ${apexRows.evaluations} evaluations in this run${apexRows.hypotheses + apexRows.evaluations ? " (INTEGRITY PROBLEM: it must write none; they are excluded)" : ""}.` },
        source: "the dossier rebuilt now from hypotheses, evidence links, evaluations and the producing steps' lead keys" };
    } catch (error) { investigations = { available: false, reason: `the dossier cannot be built now (fails closed): ${error instanceof Error ? error.message.slice(0, 300) : "error"}` }; }
  }

  // ---- 4. dependencies
  let dependencies: Record<string, unknown>;
  const dstep = step(DEPENDENCY_STEP_KEY);
  if (!dstep) dependencies = { stage: "not_in_run", reason: "not recorded: this run was created without the dependency stage; submodules, remappings and packages were not resolved (unresolved imports, if any, are in the shared model and the dossier coverage)", items: [] };
  else {
    try {
      const dm = await dependencyManifestOfRun(pool, runId);
      if (!dm.manifest) dependencies = { stage: dstep.status, reason: `not recorded: the dependency stage is ${dstep.status} and has no manifest`, items: [] };
      else {
        const ext = doc && doc.sections.external_dependencies.status === "computed" ? doc.sections.external_dependencies.imports : null;
        const so = out(SLITHER_STEP_KEY); const sl = engines.find((e) => e.id === "slither")!;
        const items = dependencyViews(dm.manifest, ext, { ran: sl.ran, abstention: sl.ran === "abstained" ? { code: String(so.abstention?.code ?? ""), detail: String(so.abstention?.detail ?? "") } : null, provided: Array.isArray(so.dependencies?.acquired) ? so.dependencies.acquired : null });
        dependencies = { stage: dstep.status, manifest_digest: dm.manifest.digest, derived_by: dm.derived_by, digest_checked: "re-computed on read", parent: dm.manifest.parent, limits: dm.manifest.limits,
          counts: { acquired: items.filter((i) => i.status === "acquired").length, refused: items.filter((i) => i.status === "refused").length, packages_not_acquired: items.filter((i) => i.status === "not_acquired").length },
          items: items.slice(0, 600), remappings: dm.manifest.remappings.map((r) => ({ remapping: `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`, declared_in: `${r.declared_in}:${r.line}`, resolves_to: r.resolves_to, available: r.available })),
          limitations: dm.manifest.limitations, model_uses_this_manifest: doc ? doc.dependency_manifest_digest === dm.manifest.digest : NOT_RECORDED,
          source: "the acquire_dependencies step's manifest (digest re-checked), the shared model's import facts and the compiler stage's output" };
      }
    } catch (error) { dependencies = { stage: dstep.status, reason: `REFUSED on read: ${error instanceof Error ? error.message.slice(0, 300) : "integrity error"}`, items: [] }; }
  }

  // ---- 5. operational state labels, from evidence only
  const keys = [ANALYZE_STEP_KEY, SLITHER_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY, APEX_SHADOW_STEP_KEY, DEPENDENCY_STEP_KEY, ACQUIRE_STEP_KEY];
  const counts = new Map((await pool.query<Row>(
    `SELECT step_key, count(DISTINCT workflow_run_id)::int AS runs, count(*) FILTER (WHERE status = 'succeeded')::int AS ok, max(completed_at) FILTER (WHERE status = 'succeeded') AS ok_at FROM workflow_steps
      WHERE step_key = ANY($1::text[]) AND (step_key <> $2 OR input->>'scope' = 'repository_research') GROUP BY step_key`, [keys, SLITHER_STEP_KEY])).rows.map((r) => [String(r.step_key), r]));
  const withModel = (await pool.query<Row>("SELECT count(*)::int AS n FROM workflow_steps WHERE step_key = $1 AND status = 'succeeded' AND output ? 'shared_model_sha256'", [ANALYZE_STEP_KEY])).rows[0]!.n as number;
  const withKeys = (await pool.query<Row>("SELECT count(*)::int AS n FROM workflow_steps WHERE status = 'succeeded' AND output->>'lead_key_scheme' IS NOT NULL")).rows[0]!.n as number;
  const hasIndependence = (await pool.query<{ t: string | null }>("SELECT to_regclass('public.evaluation_independence')::text AS t")).rows[0]?.t != null;
  // Independent validation of an engine's leads: THIS RUN only, each lead by the latest evaluation of each evaluator (the 0016 view
  // hypothesis_independence, whose `independently_supported` is a SUPPORTING evaluation by another analysis family). A contradiction by
  // another family is the opposite of validation and can never produce a yes.
  const independence = new Map<string, IndependenceCounts>();
  if (hasIndependence) for (const r of (await pool.query<Row>(
    `SELECT h.generator_id, count(*)::int AS leads,
            count(*) FILTER (WHERE i.independently_supported AND i.contradicts = 0)::int AS supported, count(*) FILTER (WHERE i.independently_supported AND i.contradicts > 0)::int AS disputed,
            count(*) FILTER (WHERE NOT i.independently_supported AND i.contradicts > 0)::int AS contradicted, count(*) FILTER (WHERE NOT i.independently_supported AND i.contradicts = 0 AND i.same_family_supports > 0)::int AS same_family_only
       FROM hypotheses h JOIN hypothesis_independence i ON i.hypothesis_id = h.id WHERE h.workflow_run_id = $1 GROUP BY h.generator_id`, [runId])).rows) independence.set(String(r.generator_id), { leads: Number(r.leads), supported: Number(r.supported), disputed: Number(r.disputed), contradicted: Number(r.contradicted), same_family_only: Number(r.same_family_only) });
  const avail = availability(env); const cap = (id: string) => avail.find((a) => a.capability.id === id);
  const inThisRun = (key: string) => (step(key)?.status === "succeeded" ? "succeeded in this run" : step(key) ? `${step(key)!.status} in this run` : "not a stage of this run");
  const implemented = (key: string, capId: string | null): StateLabel => ({ value: "yes", evidence: `this build registers step key ${key}${capId ? (CAPABILITIES.some((c) => c.id === capId) ? `; capability ${capId} is declared in the registry` : `; no capability ${capId} in the registry`) : ""}` });
  const tested: StateLabel = { value: "not_recorded", evidence: "no record of a test run is stored in the database or in this process's build information" };
  const integrated = (key: string): StateLabel => { const c = counts.get(key); return c && c.runs > 0 ? { value: "yes", evidence: `${c.runs} run(s) in this database were created with the ${key} stage (workflow_steps)` } : { value: "not_recorded", evidence: `no run in this database has a ${key} step` }; };
  const executed = (key: string): StateLabel => { const c = counts.get(key); return c && c.ok > 0 ? { value: "yes", evidence: `${c.ok} succeeded step(s) in this database, the last at ${iso(c.ok_at)}; ${inThisRun(key)}` } : { value: "no", evidence: `no succeeded ${key} step in this database; ${inThisRun(key)}` }; };
  const switchLabel = (name: string, on: boolean): StateLabel => ({ value: on ? "yes" : "no", evidence: `${name} is ${on ? "" : "not "}"true" in the API process environment (a worker's own environment decides what it claims)` });
  const validated = (generatorId: string | null): StateLabel => generatorId === null ? { value: "not_recorded", evidence: "no independent evaluation of this component is stored (its outputs are not leads that an evaluator of another family judges)" }
    : !hasIndependence ? { value: "not_recorded", evidence: "the independence view (migration 0016) is not applied in this database" }
    : independenceLabel(generatorId, independence.get(generatorId) ?? null);
  const deployed: StateLabel = dataKind === "production" ? { value: "yes", evidence: "the API process answering this request is labelled production (HUB_DATA_KIND)" } : { value: "no", evidence: `the API process answering this request is labelled "${dataKind}", not production` };
  const labels = (l: Omit<Record<StateKey, StateLabel>, "tested" | "production_deployed">): Record<StateKey, StateLabel> => ({ ...l, tested, production_deployed: deployed });
  const slitherCap = cap("slither");
  const states: ComponentStates[] = [
    { id: "shared_model", label: "Shared protocol model", labels: labels({ implemented: implemented(ANALYZE_STEP_KEY, null), integrated: withModel > 0 ? { value: "yes", evidence: `${withModel} analysis step(s) in this database recorded a shared model hash` } : { value: "not_recorded", evidence: "no analysis step in this database recorded a shared model" },
      available: switchLabel("STRUCTURAL_ANALYSIS_ENABLED", env["STRUCTURAL_ANALYSIS_ENABLED"] === "true"), executed: recordedSha ? { value: "yes", evidence: `built and stored in this run (${recordedSha.slice(0, 12)}…); ${withModel} in this database` } : { value: "no", evidence: `not built in this run; ${withModel} in this database` }, independently_validated: validated(null) }) },
    { id: "structural_analysis", label: "Structural Analysis", labels: labels({ implemented: implemented(ANALYZE_STEP_KEY, "solidity-structural-specialists"), integrated: integrated(ANALYZE_STEP_KEY), available: switchLabel("STRUCTURAL_ANALYSIS_ENABLED", env["STRUCTURAL_ANALYSIS_ENABLED"] === "true"), executed: executed(ANALYZE_STEP_KEY), independently_validated: validated("solidity-structural-specialists") }) },
    { id: "slither", label: "Slither", labels: labels({ implemented: implemented(SLITHER_STEP_KEY, "slither"), integrated: integrated(SLITHER_STEP_KEY),
      available: slitherCap?.available && env["SLITHER_SCAN_ENABLED"] === "true" ? { value: "yes", evidence: "SLITHER_SCAN_ENABLED is \"true\" and both pinned binaries are configured in the API process environment" } : { value: "no", evidence: `${slitherCap?.available ? "the pinned binaries are configured" : slitherCap?.reason ?? "not declared"}; SLITHER_SCAN_ENABLED is ${env["SLITHER_SCAN_ENABLED"] === "true" ? "" : "not "}"true" (API process environment)` },
      executed: executed(SLITHER_STEP_KEY), independently_validated: validated("slither") }) },
    { id: "challenge", label: "Challenge (execution validators)", labels: labels({ implemented: implemented(CHALLENGE_STEP_KEY, "agentsmith-execution-validators"), integrated: integrated(CHALLENGE_STEP_KEY), available: switchLabel("STRUCTURAL_ANALYSIS_ENABLED", env["STRUCTURAL_ANALYSIS_ENABLED"] === "true"), executed: executed(CHALLENGE_STEP_KEY), independently_validated: validated(null) }) },
    { id: "dossier", label: "Dossier", labels: labels({ implemented: implemented(DOSSIER_STEP_KEY, null), integrated: integrated(DOSSIER_STEP_KEY), available: switchLabel("STRUCTURAL_ANALYSIS_ENABLED", env["STRUCTURAL_ANALYSIS_ENABLED"] === "true"), executed: executed(DOSSIER_STEP_KEY), independently_validated: validated(null) }) },
    { id: "lead_identity", label: "Shared lead identity (key scheme 2)", labels: labels({ implemented: implemented(ANALYZE_STEP_KEY, null), integrated: withKeys > 0 ? { value: "yes", evidence: `${withKeys} step output(s) in this database record lead keys with a scheme` } : { value: "not_recorded", evidence: "no step output in this database records a lead-key scheme" },
      available: switchLabel("STRUCTURAL_ANALYSIS_ENABLED", env["STRUCTURAL_ANALYSIS_ENABLED"] === "true"), executed: typeof ao.lead_key_scheme === "string" ? { value: "yes", evidence: `this run's analysis step recorded ${ao.lead_key_scheme}` } : { value: "no", evidence: "this run's analysis step recorded no lead-key scheme" }, independently_validated: validated(null) }) },
    { id: "dependency_acquisition", label: "Dependency acquisition", labels: labels({ implemented: implemented(DEPENDENCY_STEP_KEY, null), integrated: integrated(DEPENDENCY_STEP_KEY), available: switchLabel(DEPENDENCY_SWITCH, env[DEPENDENCY_SWITCH] === "true"), executed: executed(DEPENDENCY_STEP_KEY), independently_validated: validated(null) }) },
    { id: "apex_shadow", label: "APEX shadow (measurement only)", labels: labels({ implemented: implemented(APEX_SHADOW_STEP_KEY, null), integrated: integrated(APEX_SHADOW_STEP_KEY),
      available: { value: "not_applicable", evidence: "no switch makes it generally available: it exists only in a run created for the approved target with a recorded approval" }, executed: executed(APEX_SHADOW_STEP_KEY),
      independently_validated: { value: "no", evidence: `${APEX_SHADOW_LABEL}: by its own label; nothing it records is evaluated or used as evidence` } }) },
  ];

  return { version: COORDINATION_VERSION, generated_at: iso(run.now), development_only: true,
    run: { id: run.id, workflow_type: run.workflow_type, status: run.status, repository: run.input?.value ?? null, ref: run.input?.ref ?? null, snapshot_id: snap?.id ?? null, snapshot_sealed: !!snap?.sealed_at },
    shared_model, engines, model_consistency, investigations, dependencies, states: { rules: STATE_RULES, values: { yes: "the stated evidence exists", no: "the evidence was looked for and is absent", not_recorded: "nothing is stored that could establish it", not_applicable: "the label does not apply to this component" }, components: states } };
}
