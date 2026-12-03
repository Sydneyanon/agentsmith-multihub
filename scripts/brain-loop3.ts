/**
 * LOOP-3 on real code, development measurement 1 (eval/dev/brain-loop3-unseen-1/RULES.md, committed with this file before it is run).
 *
 * On ONE repository chosen by the rules' selection rule (pinned below), with the committed code only:
 *   - schema 1, schema 2 by builder state-conditions/1 and by state-conditions/2; rule H2/1 and H2/2; rule H1 (for X-TWO-CALL);
 *   - engine leads computed now: the structural analyzer (pipeline.computeStructuralAnalysis) and Slither (engine/tools/slither.runSlither
 *     and its one lead mapping recordSlitherLeads), exactly the step functions of a repository_research run, without a database;
 *   - every H2/2 question through X-STATE-SEQUENCE@2 and @1; every H1 question through X-TWO-CALL@2 and @1 (each experiment's own
 *     `hypothesisRule` decides which questions it takes);
 *   - the lesson checks and the demonstration rule, mechanically.
 * Local tools only (a verified tools image); no network; no AI call; no database; writes one file, once.
 *
 * Function ids are parsed only by apps/api/src/brain/function-id.ts (lesson L5). The pure parts are exported and unit-tested on
 * synthetic fixtures (scripts/brain-loop3.test.ts); `main` runs only when this file is executed.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ProgramIndex } from "../apps/api/src/analysis/solidity/index.js";
import { identifyLead, leadKeysOf, LeadSourceIndex, normaliseFunction, type LeadIdentity } from "../apps/api/src/analysis/solidity/lead-identity.js";
import { computeStructuralAnalysis, findingLocator, rejectUncitableFindings } from "../apps/api/src/analysis/solidity/pipeline.js";
import { buildProtocolModel } from "../apps/api/src/analysis/solidity/protocol-model.js";
import { buildSharedModel, type SharedModelContext, type SharedProtocolModel } from "../apps/api/src/analysis/solidity/shared-model.js";
import { SLITHER_SCAN_DEFAULTS } from "../apps/api/src/analysis/solidity/slither-step.js";
import { analyzeSources } from "../apps/api/src/analysis/solidity/specialists.js";
import { buildStateConditions, STATE_CONDITIONS_BUILDER, STATE_CONDITIONS_BUILDER_2, type StateConditionsDoc } from "../apps/api/src/analysis/solidity/state-conditions.js";
import { nonProductionReason } from "../apps/api/src/analysis/target-eligibility.js";
import { bareContract, parseFunctionId, type FunctionId, type FunctionIdError } from "../apps/api/src/brain/function-id.js";
import { generateHypotheses, HYPOTHESIS_RULES_VERSION, type BrainHypothesis } from "../apps/api/src/brain/hypothesize.js";
import { generateStateHypotheses, STATE_RULES_VERSION, STATE_RULES_VERSION_2, type GeneratedStateHypotheses, type StateHypothesis } from "../apps/api/src/brain/hypothesize-state.js";
import { runStateSequence, STATE_SEQUENCE, type StateSequenceRun } from "../apps/api/src/engine/reproduction/brain-state-sequence.js";
import { runStateSequence2, STATE_SEQUENCE_2, type StateSequence2Run } from "../apps/api/src/engine/reproduction/brain-state-sequence-2.js";
import { runTwoCall, TWO_CALL, type TwoCallRun } from "../apps/api/src/engine/reproduction/brain-two-call.js";
import { runTwoCall2, TWO_CALL_2, type TwoCall2Run } from "../apps/api/src/engine/reproduction/brain-two-call-2.js";
import { recordSlitherLeads, runSlither, type SlitherRun } from "../apps/api/src/engine/tools/slither.js";
import type { ToolFailure } from "../apps/api/src/engine/tools/run-tool.js";
import { selectSolc } from "../apps/api/src/engine/tools/solc-select.js";
import { verifiedTools, type VerifiedTools } from "../apps/api/src/engine/tools/tools-image.js";
import { claimFingerprint, decodeUtf8Strict, extractSpan, type ResearchStore, type StepLease } from "../apps/api/src/research-state.js";

/** Fixed by the rules' selection (eval/dev/brain-loop3-unseen-1/RULES.md, "Selection"). The runner refuses anything else. */
export const LOOP3 = {
  id: "LOOP-3",
  folder: "eval/dev/brain-loop3-unseen-1",
  repository: "SunWeb3Sec/DeFiVulnLabs",
  head: "f61f6ee5c3f89eb7685030647f8df19997596f8b",
  tree: "fc979a47a806fb6bc7ce8d6042b015bf0ebba958",
  sol_files: 57,
  sol_manifest_sha256: "0793ea7fb77a19d67073a7ab3be87949bd6e31adb20db8f0fbb3a5cba7046f0d",
  /** the preregistered reproduction files, byte-identical to 88031fc (checked before anything runs) */
  frozen: {
    "apps/api/src/engine/reproduction/registry.ts": "d2892f32c31d5196079ca0d13e4209ba054cea791e3e2a4cbd4097159ad42ef1",
    "apps/api/src/engine/reproduction/template-author.ts": "db9907ae41a7243f7503be2b3803717ad9ae86d1c1d8e8652f1f797c8ff0362e",
    "apps/api/src/engine/reproduction/derive.ts": "9df891232eb04ccc5f94588fbf9343983e1e63fe3e5ea9e76e458e65f6165a38",
  } as Record<string, string>,
  /** the only frozen-runner type-check exception that existed when these rules were written (lesson L6) */
  frozen_runner_exceptions: ["scripts/brain-h2-nssc.ts"],
  experiment_timeout_ms: 300_000,
} as const;

export type SolFile = { path: string; content: Buffer };
export type Snapshot = { repository: string; commit_sha: string; manifest_sha256: string };
type J = Record<string, unknown>;

export const sha256 = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
const byUtf8 = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const count = <T>(xs: readonly T[], f: (x: T) => string): Record<string, number> => xs.reduce((m: Record<string, number>, x) => { const k = f(x); m[k] = (m[k] ?? 0) + 1; return m; }, {});

// ------------------------------------------------------------------------------------------------ the snapshot (rules: Selection, Inputs)
/** git's object id of a blob: sha1 over "blob <length>\0" and the bytes */
export const gitBlobId = (content: Buffer): string => createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${content.length}\0`, "utf8"), content])).digest("hex");
export type TreeEntry = { mode: string; type: string; object: string; path: string };
/** `git ls-tree -r --full-tree -z` output: `<mode> <type> <object>\t<path>\0` per entry */
export function parseLsTree(z: string): TreeEntry[] {
  return z.split("\0").filter((s) => s.length > 0).map((s) => {
    const tab = s.indexOf("\t"); const [mode = "", type = "", object = ""] = s.slice(0, tab).split(" ");
    return { mode, type, object, path: s.slice(tab + 1) };
  });
}
/** a `.sol` file in the rules' sense: a blob of mode 100644 or 100755 whose path ends in `.sol` (case sensitive) */
export const isSolEntry = (e: TreeEntry): boolean => e.type === "blob" && (e.mode === "100644" || e.mode === "100755") && e.path.endsWith(".sol");
/** sha256 of one line `<path>\t<sha256 of content>\n` per file, ordered by the UTF-8 bytes of the path */
export function solManifestSha256(files: ReadonlyArray<{ path: string; content: Buffer }>): string {
  return sha256([...files].sort((a, b) => byUtf8(a.path, b.path)).map((f) => `${f.path}\t${sha256(f.content)}\n`).join(""));
}
/** what differs from the pinned snapshot; empty when the clone is the one the rules name */
export function snapshotProblems(got: { head: string; tree: string; files: readonly SolFile[] }, want: { head: string; tree: string; sol_files: number; sol_manifest_sha256: string } = LOOP3): string[] {
  const p: string[] = [];
  if (got.head !== want.head) p.push(`HEAD is ${got.head}, not ${want.head}`);
  if (got.tree !== want.tree) p.push(`tree is ${got.tree}, not ${want.tree}`);
  if (got.files.length !== want.sol_files) p.push(`${got.files.length} .sol files, not ${want.sol_files}`);
  const m = solManifestSha256(got.files); if (m !== want.sol_manifest_sha256) p.push(`.sol manifest is ${m}, not ${want.sol_manifest_sha256}`);
  return p;
}
/** every `.sol` file at the clone's HEAD, read from git's objects (the working tree is never read), each blob re-hashed */
export function readClone(clone: string): { head: string; tree: string; files: SolFile[] } {
  const git = (...args: string[]) => execFileSync("git", ["-C", clone, ...args], { maxBuffer: 512 * 1024 * 1024 });
  const head = git("rev-parse", "HEAD").toString("utf8").trim(); const tree = git("rev-parse", "HEAD^{tree}").toString("utf8").trim();
  const files = parseLsTree(git("ls-tree", "-r", "--full-tree", "-z", "HEAD").toString("utf8")).filter(isSolEntry).map((e) => {
    const content = git("cat-file", "blob", e.object);
    if (gitBlobId(content) !== e.object) throw new Error(`blob ${e.object} of ${e.path} does not hash to its id`);
    return { path: e.path, content };
  }).sort((a, b) => byUtf8(a.path, b.path));
  return { head, tree, files };
}

// ------------------------------------------------------------------------------------------------ engine leads (rules: Engine leads)
export type EngineLead = { producer: "structural" | "slither"; class: string; lead_key: string; file: string; contract: string; function: string; non_production: string | null };
const leadOf = (producer: EngineLead["producer"], k: LeadIdentity): EngineLead =>
  ({ producer, class: k.anchor.class, lead_key: k.lead_key, file: k.facts.file, contract: bareContract(k.anchor.contract), function: normaliseFunction(k.anchor.function), non_production: nonProductionReason(k.facts.file) });
/** identity of a function for matching (LOOP-1's rule): (file, contract name without `@path`, function name; parameters ignored) */
export const functionKey = (file: string, contract: string, fn: string): string => `${file}\u0000${bareContract(contract)}\u0000${normaliseFunction(fn)}`;
export type LeadMap = Map<string, EngineLead[]>;
export function leadMap(leads: readonly EngineLead[]): LeadMap {
  const m: LeadMap = new Map();
  for (const l of leads) { const k = functionKey(l.file, l.contract, l.function); const have = m.get(k); if (have) have.push(l); else m.set(k, [l]); }
  return m;
}

/** The structural analyzer as the analyze_structure step runs it; `unfiltered` (descriptive only) is the same analysis before the production-target filter. */
export function structuralLeads(sources: ReadonlyArray<{ path: string; text: string }>, ctx: SharedModelContext, model: { doc: SharedProtocolModel; sha256: string }) {
  const c = computeStructuralAnalysis(sources, ctx);
  const leads = (c.leadIdentities ?? []).map((k) => leadOf("structural", k));
  const cited = rejectUncitableFindings(analyzeSources(sources).findings, sources).kept;
  const ix = new LeadSourceIndex(sources, model.doc, { model_sha256: model.sha256, ...ctx.snapshot });
  const unfiltered = cited.map((f) => leadOf("structural", identifyLead(ix, findingLocator(f))));
  return { leads, unfiltered, shared_model_sha256: c.sharedModel?.sha256 ?? null, state_conditions_sha256: c.stateConditions?.sha256 ?? null, non_production_excluded: c.nonProductionExcluded, problems: c.problems.length };
}

/**
 * The research store's two calls recordSlitherLeads makes, in memory: a span must name existing lines of a stored file (as
 * ResearchStore.createEvidenceSpan checks), the same lines give the same span, and a hypothesis's identity is its claim fingerprint
 * (ResearchStore.createHypothesis); a repeat with another rationale is refused, as the store refuses it.
 */
export class MemoryLeadStore implements Pick<ResearchStore, "createEvidenceSpan" | "createHypothesis"> {
  private readonly spans = new Map<string, string>(); private readonly hyps = new Map<string, { id: string; rationale: string }>();
  constructor(private readonly files: ReadonlyMap<string, Buffer>) {}
  async createEvidenceSpan(_lease: StepLease, input: { snapshotId: string; path: string; lineStart: number; lineEnd: number }): Promise<string> {
    const content = this.files.get(input.path); if (!content) throw new Error(`${input.path} is not a stored file of the snapshot`);
    if (extractSpan(decodeUtf8Strict(content), input.lineStart, input.lineEnd) === null) throw new Error(`lines ${input.lineStart}-${input.lineEnd} do not exist in ${input.path}`);
    const k = `${input.path}\u0000${input.lineStart}\u0000${input.lineEnd}`; const have = this.spans.get(k); if (have) return have;
    const id = `span-${sha256(k).slice(0, 16)}`; this.spans.set(k, id); return id;
  }
  async createHypothesis(_lease: StepLease, input: Parameters<ResearchStore["createHypothesis"]>[1]): Promise<{ id: string; created: boolean }> {
    const fp = claimFingerprint({ snapshotId: input.snapshotId, family: input.family, claim: input.claim, generator: input.generator, spans: input.spans });
    const have = this.hyps.get(fp);
    if (have) { if (have.rationale !== input.rationale) throw new Error(`hypothesis ${have.id} repeated with another rationale`); return { id: have.id, created: false }; }
    const id = `hyp-${fp.slice(0, 16)}`; this.hyps.set(fp, { id, rationale: input.rationale }); return { id, created: true };
  }
}
export type SlitherResult = SlitherRun | { ok: false; failure: ToolFailure; durationMs: number };
/** Slither's leads as the slither_scan step records them (SLITHER_SCAN_DEFAULTS, the whole snapshot in scope, lead keys by the same derivation) */
export async function slitherLeads(run: SlitherResult, files: readonly SolFile[], sources: ReadonlyArray<{ path: string; text: string }>, snapshot: Snapshot, model: { doc: SharedProtocolModel; sha256: string }) {
  if (!run.ok) return { status: "abstained" as const, abstention: run.failure, leads: [] as EngineLead[], wall_ms: run.durationMs };
  const store = new MemoryLeadStore(new Map(files.map((f) => [f.path, f.content])));
  const rec = await recordSlitherLeads(store, { stepId: "loop3", workerId: "loop3" }, { snapshotId: "loop3", run, paths: new Set(files.map((f) => f.path)), includeContract: () => true, maxLeads: SLITHER_SCAN_DEFAULTS.maxLeads });
  const ix = new LeadSourceIndex(sources, model.doc, { model_sha256: model.sha256, ...snapshot });
  const keys = leadKeysOf(ix, rec.leads.map((l) => ({ id: l.hypothesisId, class: l.class, file: l.file, line: l.line, contract: l.contract, function: l.function, mechanismLines: l.mechanism_lines ?? [], written: l.written ?? [], pointerSource: "worker_reported" as const })));
  return { status: "tool_completed" as const, version: run.version, verified: run.verified, leads: keys.map((k) => leadOf("slither", k)), detections_total: run.detections.length,
    informational_detections: Object.values(rec.unmapped).reduce((a, b) => a + b, 0), non_production_excluded: rec.nonProduction, unanchored: rec.unanchored, outside_snapshot_contracts: rec.outside, leads_not_recorded: rec.notRecorded,
    compilations: (run.compilations ?? []).map((c) => ({ path: c.path, outcome: c.outcome, solc: c.solc })), file_abstentions: (run.compilations ?? []).filter((c) => c.outcome !== "compiled").length, wall_ms: run.durationMs };
}

// ------------------------------------------------------------------------------------------------ questions and matching (rules: Matching)
export type Side = { raw: string; parsed: boolean; reason: string | null; contract: string | null; contract_name: string | null; function: string | null; declaration: string | null; file: string | null; non_production: string | null; key: string | null };
export function side(raw: string, file: string | null): Side {
  const p: FunctionId | FunctionIdError = parseFunctionId(raw);
  if (!p.ok) return { raw, parsed: false, reason: p.reason, contract: null, contract_name: null, function: null, declaration: null, file, non_production: file === null ? null : nonProductionReason(file), key: null };
  return { raw, parsed: true, reason: file === null ? "no source file in the evidence" : null, contract: p.contract, contract_name: p.name_of_contract, function: p.function, declaration: p.declaration, file,
    non_production: file === null ? null : nonProductionReason(file), key: file === null ? null : functionKey(file, p.contract, p.function) };
}
export type Category = "unparsed" | "overlap_guarded" | "overlap_writer_only" | "engine_policy_excluded" | "brain_only";
/**
 * LOOP-1's categories, plus `engine_policy_excluded`: no lead, but a function's file is one the pipeline never takes a lead target from.
 * `policy: false` is the descriptive view before the production filter, where that category does not apply.
 */
export function categorise(g: Side, w: Side, leads: LeadMap, policy = true): { category: Category; on_guarded: EngineLead[]; on_writer: EngineLead[] } {
  if (!g.key || !w.key) return { category: "unparsed", on_guarded: [], on_writer: [] };
  const onG = leads.get(g.key) ?? [], onW = leads.get(w.key) ?? [];
  const category: Category = onG.length ? "overlap_guarded" : onW.length ? "overlap_writer_only" : policy && (g.non_production || w.non_production) ? "engine_policy_excluded" : "brain_only";
  return { category, on_guarded: onG, on_writer: onW };
}
const briefLeads = (ls: readonly EngineLead[]) => ls.map((l) => ({ producer: l.producer, class: l.class, lead_key: l.lead_key }));
export type Compile = { file: string; contract: string; writer: string; guarded: string } | null;
/** what the experiments are given: the file that declares the guarded contract, its bare name, and `<name>.<declaration>` for both calls */
export function compileInput(g: Side, w: Side, ix: ProgramIndex): { compile: Compile; not_run: string | null } {
  if (!g.parsed || !w.parsed || !g.contract || !w.contract || !g.contract_name || !g.declaration || !w.declaration) return { compile: null, not_run: "unparsed_id" };
  if (w.contract !== g.contract) return { compile: null, not_run: "writer_in_another_contract" };
  const file = ix.contracts.get(g.contract)?.file; if (!file) return { compile: null, not_run: "contract_not_in_index" };
  return { compile: { file, contract: g.contract_name, writer: `${g.contract_name}.${w.declaration}`, guarded: `${g.contract_name}.${g.declaration}` }, not_run: null };
}
export type QuestionRow = { rule: string; id: string; kind: string | null; variable: string; guarded: Side; writer: Side; category: Category; unfiltered_category: Category;
  engine_leads_on_guarded: ReturnType<typeof briefLeads>; engine_leads_on_writer: ReturnType<typeof briefLeads>; structural_unfiltered_on_guarded: number; structural_unfiltered_on_writer: number;
  compile: Compile; not_run: string | null; experiments: { at2: StateSequence2Run | TwoCall2Run | null; at1: StateSequenceRun | TwoCallRun | null }; second_run_at2: StateSequence2Run | TwoCall2Run | null; deterministic: boolean | null };
function row(rule: string, id: string, kind: string | null, variable: string, g: Side, w: Side, ix: ProgramIndex, pipeline: LeadMap, unfiltered: LeadMap): QuestionRow {
  const c = categorise(g, w, pipeline), u = categorise(g, w, unfiltered, false); const ci = compileInput(g, w, ix);
  const uf = (s: Side) => (s.key ? (unfiltered.get(s.key) ?? []).filter((l) => l.producer === "structural").length : 0);
  return { rule, id, kind, variable, guarded: g, writer: w, category: c.category, unfiltered_category: u.category, engine_leads_on_guarded: briefLeads(c.on_guarded), engine_leads_on_writer: briefLeads(c.on_writer),
    structural_unfiltered_on_guarded: uf(g), structural_unfiltered_on_writer: uf(w), compile: ci.compile, not_run: ci.not_run, experiments: { at2: null, at1: null }, second_run_at2: null, deterministic: null };
}
/** an H2 question: G's file is its condition's, W's is its write's (LOOP-1) */
export const h2Row = (h: StateHypothesis, ix: ProgramIndex, pipeline: LeadMap, unfiltered: LeadMap, rule: string): QuestionRow =>
  row(rule, h.id, h.condition.kind, h.target.variable, side(h.target.function, h.supporting_evidence[0]?.at[0]?.file ?? null), side(h.target.unlocked_by, h.supporting_evidence[1]?.at[0]?.file ?? null), ix, pipeline, unfiltered);
/** an H1 question: each function's file from schema 1's permissions section */
export function h1Row(h: BrainHypothesis, model: SharedProtocolModel, ix: ProgramIndex, pipeline: LeadMap, unfiltered: LeadMap): QuestionRow {
  const perms = model.sections.actors_permissions; const fileOf = (fn: string) => (perms.status === "computed" ? perms.functions.find((f) => f.function === fn)?.at[0]?.file ?? null : null);
  return row(HYPOTHESIS_RULES_VERSION, h.id, null, h.target.variable, side(h.target.function, fileOf(h.target.function)), side(h.target.unlocked_by, fileOf(h.target.unlocked_by)), ix, pipeline, unfiltered);
}

// ------------------------------------------------------------------------------------------------ H2/1 against H2/2 (rules: Versions)
type Pair = { g: string; w: string; component: string; v: string };
const pairOf = (h: StateHypothesis): Pair => { const t = h.target.variable; const dot = t.lastIndexOf("."); return { g: h.target.function, w: h.target.unlocked_by, component: t.slice(0, dot), v: t.slice(dot + 1) }; };
const roleIsAccounting = (model: SharedProtocolModel, component: string, v: string): boolean =>
  model.sections.state.status === "computed" && model.sections.state.variables.some((x) => x.component === component && x.variable === v && x.roles.some((r) => /^(ledger|aggregate)\b/.test(r)));
/** L1: the writer's write of the variable is caller_guarded UNKNOWN in the version 2 document */
export const writerGatedUnknown = (x2: StateConditionsDoc, p: Pair): boolean =>
  x2.sections.state_conditions.writes.some((w) => w.component === p.component && w.variable === p.v && w.function === p.w && w.caller_guarded.value === null);
/** L2: the contracts that declare the variable, from the version 2 document's guarded-function conditions that read it; true when one holds a ledger or aggregate role */
export function declaredAccounting(x2: StateConditionsDoc, model: SharedProtocolModel, p: Pair): boolean | null {
  const decl = x2.sections.state_conditions.conditions.filter((c) => c.function === p.g && c.reads.value.includes(p.v)).map((c) => c.reads_declared_in?.value[p.v]).filter((d): d is string => typeof d === "string");
  return decl.length ? decl.some((d) => roleIsAccounting(model, d, p.v)) : null;
}
const siteKey = (w: StateConditionsDoc["sections"]["state_conditions"]["writes"][number]) => `${w.component}\u0000${w.variable}\u0000${w.function}\u0000${w.at[0]?.file ?? ""}\u0000${w.at[0]?.line_start ?? 0}`;
/** L7: sites (contract, variable, function, file, line) with two or more writes in version 2, and how version 1 recorded them */
export function writeSites(x1: StateConditionsDoc, x2: StateConditionsDoc) {
  const c1 = count(x1.sections.state_conditions.writes, siteKey), c2 = count(x2.sections.state_conditions.writes, siteKey);
  const multi = Object.entries(c2).filter(([, n]) => n >= 2).map(([k, n]) => ({ k, v1: c1[k] ?? 0, v2: n }));
  const fewer = Object.entries(c1).filter(([k, n]) => (c2[k] ?? 0) < n).length;
  return { writes_v1: x1.sections.state_conditions.writes.length, writes_v2: x2.sections.state_conditions.writes.length, sites: multi.length,
    sites_recorded_both: multi.filter((s) => s.v1 === 1).length, sites_fewer_in_v2: fewer,
    site_list: multi.map((s) => { const [component, variable, fn, file, line] = s.k.split("\u0000"); return { component, variable, function: fn, file, line: Number(line), v1: s.v1, v2: s.v2 }; }) };
}
export type DiffReason = { id: string; reason: string; source: "recorded_note" | "derived_from_documents" | "none" };
/** every question asked by one version and not the other, with version 2's recorded reason where it records one, else the reason derived mechanically */
export function versionDiff(q1: GeneratedStateHypotheses, q2: GeneratedStateHypotheses, x2: StateConditionsDoc, model: SharedProtocolModel) {
  const ids1 = new Set(q1.hypotheses.map((h) => h.id)), ids2 = new Set(q2.hypotheses.map((h) => h.id));
  const multiW = new Set(x2.sections.state_conditions.writes.filter((w, _i, all) => all.filter((o) => siteKey(o) === siteKey(w)).length >= 2).map((w) => `${w.component}\u0000${w.variable}\u0000${w.function}`));
  const dropped: DiffReason[] = q1.hypotheses.filter((h) => !ids2.has(h.id)).map((h) => {
    const p = pairOf(h);
    if (q2.not_generated.some((n) => n.startsWith(`${p.g} <- ${p.w}: the write to ${p.v} runs under a gate`))) return { id: h.id, reason: "L1: writer's caller check unknown (gate through an unresolved call)", source: "recorded_note" };
    if (declaredAccounting(x2, model, p) === true) return { id: h.id, reason: "L2: ledger or aggregate role in the declaring contract", source: "derived_from_documents" };
    return { id: h.id, reason: "unexplained", source: "none" };
  });
  const added: DiffReason[] = q2.hypotheses.filter((h) => !ids1.has(h.id)).map((h) => {
    const p = pairOf(h);
    if (q1.not_generated.some((n) => n.startsWith(`${p.g} <- ${p.w}: both touch only the caller's own entry of ${p.v}`)) && multiW.has(`${p.component}\u0000${p.v}\u0000${p.w}`))
      return { id: h.id, reason: "L7: version 1 kept one of two writes on a line and skipped the pair as self-scoped", source: "derived_from_documents" };
    return { id: h.id, reason: "unexplained", source: "none" };
  });
  return { v1: q1.hypotheses.length, v2: q2.hypotheses.length, both: q1.hypotheses.filter((h) => ids2.has(h.id)).length, dropped, added };
}

// ------------------------------------------------------------------------------------------------ lessons (rules: Lesson checks)
export type Verdict = "helped" | "did-not-help" | "made-worse" | "no case" | "report only";
export type LessonInputs = {
  l1: { v1: number; v2: number; dropped_without_l1_note: number };
  l2: { v1: number; v2: number };
  l3: { questions_run: number; graded_at1: number; graded_at2: number; disagreements: number };
  l5: { ids_with_path: number; unparsed_rows: number };
  l7: { sites: number; sites_recorded_both: number; sites_fewer_in_v2: number };
  l9: { disambiguated: number; library_ambiguous: number };
  l10: { no_pinned_solc: number };
  l6: { exceptions_added: number };
};
/** The fixed verdict rules. No other input decides a verdict; the author review cannot change one. */
export function lessonVerdicts(m: LessonInputs): Record<string, { verdict: Verdict; metrics: J }> {
  const { l1, l2, l3, l5, l7, l9, l10, l6 } = m;
  return {
    L1: { metrics: l1, verdict: l1.v1 === 0 ? "no case" : l1.v2 > l1.v1 ? "made-worse" : l1.v2 === 0 && l1.dropped_without_l1_note === 0 ? "helped" : "did-not-help" },
    L2: { metrics: l2, verdict: l2.v1 === 0 ? "no case" : l2.v2 > l2.v1 ? "made-worse" : l2.v2 === 0 ? "helped" : "did-not-help" },
    L3: { metrics: l3, verdict: l3.questions_run === 0 ? "no case" : l3.graded_at2 < l3.graded_at1 ? "made-worse" : l3.graded_at2 > l3.graded_at1 && l3.disagreements === 0 ? "helped" : "did-not-help" },
    L5: { metrics: l5, verdict: l5.unparsed_rows > 0 ? "did-not-help" : l5.ids_with_path === 0 ? "no case" : "helped" },
    L6: { metrics: l6, verdict: l6.exceptions_added === 0 ? "helped" : "did-not-help" },
    L7: { metrics: l7, verdict: l7.sites === 0 ? "no case" : l7.sites_fewer_in_v2 > 0 ? "made-worse" : l7.sites_recorded_both === l7.sites ? "helped" : "did-not-help" },
    L9: { metrics: l9, verdict: l9.disambiguated === 0 && l9.library_ambiguous === 0 ? "no case" : l9.library_ambiguous > 0 ? "did-not-help" : "helped" },
    L10: { metrics: l10, verdict: l10.no_pinned_solc === 0 ? "no case" : "report only" },
  };
}
const GRADED_SEQ = new Set(["supported", "not_supported"]); const GRADED_TWO = new Set(["supported", "not_supported", "not_applicable"]);
const isNoPinnedSolc = (r: { outcome: string; code: string; reason: string | null } | null) => !!r && r.outcome === "abstained" && r.code === "compile_failed" && (r.reason ?? "").startsWith("no_pinned_solc");

// ------------------------------------------------------------------------------------------------ the measurement
export type SeqInput = { files: readonly SolFile[]; file: string; contract: string; writer: string; guarded: string };
export type TwoInput = { files: readonly SolFile[]; file: string; contract: string; first: string; guarded: string };
/** the tools, injected so the orchestration is testable without them; `main` binds the real ones to a verified image */
export type Deps = {
  slither: (files: readonly SolFile[]) => Promise<SlitherResult>;
  seq1: (i: SeqInput) => Promise<StateSequenceRun>; seq2: (i: SeqInput) => Promise<StateSequence2Run>;
  two1: (i: TwoInput) => Promise<TwoCallRun>; two2: (i: TwoInput) => Promise<TwoCall2Run>;
};
const sameRun = (a: { outcome: string; code: string; observations: unknown } | null, b: { outcome: string; code: string; observations: unknown } | null) =>
  !!a && !!b && a.outcome === b.outcome && a.code === b.code && JSON.stringify(a.observations) === JSON.stringify(b.observations);

export async function measure(input: { files: readonly SolFile[]; snapshot: Snapshot; frozenRunnerExceptions: readonly string[]; pinnedSolc: readonly string[] }, deps: Deps, log: (s: string) => void = () => undefined) {
  const t0 = Date.now();
  const files = input.files; const sources = files.map((f) => ({ path: f.path, text: f.content.toString("utf8") })); const snapshot = input.snapshot;
  const ctx: SharedModelContext = { snapshot, dependencies: null };
  const pm = buildProtocolModel(sources); const v1 = buildSharedModel(sources, pm, ctx);
  const x1 = buildStateConditions(sources, { sha256: v1.sha256, base_sha256: pm.sha256 }, snapshot);
  const x2 = buildStateConditions(sources, { sha256: v1.sha256, base_sha256: pm.sha256 }, snapshot, { builder: STATE_CONDITIONS_BUILDER_2 });
  const q1 = generateStateHypotheses(v1.doc, x1.doc, v1.sha256); const q2 = generateStateHypotheses(v1.doc, x2.doc, v1.sha256, { version: 2 });
  const h1 = generateHypotheses(v1.doc);
  const ix = new ProgramIndex(sources);

  const structural = structuralLeads(sources, ctx, v1);
  const slither = await slitherLeads(await deps.slither(files), files, sources, snapshot, v1);
  log(`engines: structural ${structural.leads.length} leads (${structural.unfiltered.length} before the production filter); slither ${slither.status} ${slither.leads.length} leads`);
  const pipeline = leadMap([...structural.leads, ...slither.leads]); const unfiltered = leadMap([...structural.unfiltered, ...slither.leads]);

  const rows1 = q1.hypotheses.map((h) => h2Row(h, ix, pipeline, unfiltered, STATE_RULES_VERSION));
  const rows2 = q2.hypotheses.map((h) => h2Row(h, ix, pipeline, unfiltered, STATE_RULES_VERSION_2));
  const rowsH1 = h1.hypotheses.map((h) => h1Row(h, v1.doc, ix, pipeline, unfiltered));

  for (const r of rows2) {
    if (!r.compile) { log(`${r.id}: not run (${r.not_run})`); continue; }
    const i: SeqInput = { files, ...r.compile };
    r.experiments.at2 = await deps.seq2(i); r.experiments.at1 = await deps.seq1(i);
    log(`${r.id}: ${r.category}; @2 ${r.experiments.at2.outcome} ${r.experiments.at2.code}; @1 ${r.experiments.at1.outcome} ${r.experiments.at1.code}`);
  }
  for (const r of rowsH1) {
    if (!r.compile) { log(`${r.id}: not run (${r.not_run})`); continue; }
    const i: TwoInput = { files, file: r.compile.file, contract: r.compile.contract, first: r.compile.writer, guarded: r.compile.guarded };
    r.experiments.at2 = await deps.two2(i); r.experiments.at1 = await deps.two1(i);
    log(`${r.id}: ${r.category}; @2 ${r.experiments.at2.outcome} ${r.experiments.at2.code}; @1 ${r.experiments.at1.outcome} ${r.experiments.at1.code}`);
  }
  // the demonstration rule's second run: only for Brain-only rows whose @2 outcome is supported with verified tools
  const eligible = (r: QuestionRow) => r.category === "brain_only" && r.experiments.at2?.outcome === "supported" && r.experiments.at2.tools_verified === true;
  for (const r of [...rows2, ...rowsH1].filter(eligible)) {
    const c = r.compile!;
    r.second_run_at2 = r.rule === HYPOTHESIS_RULES_VERSION ? await deps.two2({ files, file: c.file, contract: c.contract, first: c.writer, guarded: c.guarded }) : await deps.seq2({ files, ...c });
    r.deterministic = sameRun(r.experiments.at2, r.second_run_at2);
    log(`${r.id}: second @2 run ${r.second_run_at2.outcome} ${r.second_run_at2.code}; deterministic ${r.deterministic}`);
  }
  const demonstration = [...rows2, ...rowsH1].filter((r) => eligible(r) && r.deterministic === true && r.second_run_at2?.tools_verified === true).map((r) => ({ rule: r.rule, id: r.id }));

  // lessons
  const ran2 = rows2.filter((r) => r.experiments.at2 && r.experiments.at1);
  const graded = (o: string | undefined) => o !== undefined && GRADED_SEQ.has(o);
  const disagreements = ran2.filter((r) => graded(r.experiments.at2?.outcome) && graded(r.experiments.at1?.outcome) && r.experiments.at2?.outcome !== r.experiments.at1?.outcome).map((r) => r.id);
  const l1Count = (q: GeneratedStateHypotheses) => q.hypotheses.filter((h) => writerGatedUnknown(x2.doc, pairOf(h))).length;
  const l2Count = (q: GeneratedStateHypotheses) => q.hypotheses.filter((h) => declaredAccounting(x2.doc, v1.doc, pairOf(h)) === true).length;
  const diff = versionDiff(q1, q2, x2.doc, v1.doc); const sites = writeSites(x1.doc, x2.doc);
  const all = [...rows1, ...rows2, ...rowsH1];
  const at2Runs = [...rows2, ...rowsH1].map((r) => r.experiments.at2).filter((x): x is StateSequence2Run | TwoCall2Run => x !== null);
  const droppedL1 = q1.hypotheses.filter((h) => writerGatedUnknown(x2.doc, pairOf(h)) && !q2.hypotheses.some((k) => k.id === h.id)).map((h) => h.id);
  const lessonInputs: LessonInputs = {
    l1: { v1: l1Count(q1), v2: l1Count(q2), dropped_without_l1_note: droppedL1.filter((id) => diff.dropped.find((d) => d.id === id)?.source !== "recorded_note").length },
    l2: { v1: l2Count(q1), v2: l2Count(q2) },
    l3: { questions_run: ran2.length, graded_at1: ran2.filter((r) => graded(r.experiments.at1?.outcome)).length, graded_at2: ran2.filter((r) => graded(r.experiments.at2?.outcome)).length, disagreements: disagreements.length },
    l5: { ids_with_path: all.filter((r) => [r.guarded.raw, r.writer.raw].some((s) => /^[A-Za-z_$][A-Za-z0-9_$]*@/.test(s))).length, unparsed_rows: all.filter((r) => !r.guarded.parsed || !r.writer.parsed).length },
    l7: { sites: sites.sites, sites_recorded_both: sites.sites_recorded_both, sites_fewer_in_v2: sites.sites_fewer_in_v2 },
    l9: { disambiguated: at2Runs.filter((x) => x.libraries_disambiguated === true).length, library_ambiguous: at2Runs.filter((x) => x.code === "library_ambiguous").length },
    l10: { no_pinned_solc: rows2.filter((r) => isNoPinnedSolc(r.experiments.at2)).length },
    l6: { exceptions_added: input.frozenRunnerExceptions.filter((f) => !(LOOP3.frozen_runner_exceptions as readonly string[]).includes(f)).length },
  };
  const lessons = lessonVerdicts(lessonInputs);

  const outcomes = (rs: QuestionRow[], k: "at1" | "at2") => count(rs.filter((r) => r.experiments[k]), (r) => r.experiments[k]!.outcome);
  const codes = (rs: QuestionRow[], k: "at1" | "at2") => count(rs.filter((r) => r.experiments[k]), (r) => `${r.experiments[k]!.outcome}:${r.experiments[k]!.code}`);
  const secs = (rs: QuestionRow[], k: "at1" | "at2") => Math.round(rs.reduce((s, r) => s + (r.experiments[k]?.seconds ?? 0), 0) * 10) / 10;
  const top = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const abst2 = count(rows2.filter((r) => r.experiments.at2?.outcome === "abstained"), (r) => r.experiments.at2!.code);
  const notGraded = (k: "at1" | "at2") => ran2.filter((r) => ["abstained", "tool_failed"].includes(r.experiments[k]!.outcome)).length;
  const gradedN = (k: "at1" | "at2") => ran2.filter((r) => graded(r.experiments[k]?.outcome)).length;
  const brainOnly2 = rows2.filter((r) => r.category === "brain_only").length;
  const lessonsAll: Record<string, { verdict: Verdict; metrics: J }> = { ...lessons, L4: { verdict: "report only", metrics: { questions_v2: rows2.length, brain_only_v2: brainOnly2 } } };

  return {
    models: { protocol_model_sha256: pm.sha256, schema1_sha256: v1.sha256, schema2_v1_sha256: x1.sha256, schema2_v2_sha256: x2.sha256,
      structural_step_schema1_equal: structural.shared_model_sha256 === v1.sha256, condition_counts_v1: x1.doc.sections.state_conditions.counts, condition_counts_v2: x2.doc.sections.state_conditions.counts, builders: [STATE_CONDITIONS_BUILDER, STATE_CONDITIONS_BUILDER_2] },
    engines: {
      structural: { leads: structural.leads.length, by_class: count(structural.leads, (l) => l.class), before_production_filter: structural.unfiltered.length, non_production_excluded: structural.non_production_excluded, problems: structural.problems },
      slither: { ...slither, leads: slither.leads.length, by_class: count(slither.leads, (l) => l.class) },
      lead_keys: [...structural.leads, ...slither.leads].map((l) => ({ producer: l.producer, class: l.class, lead_key: l.lead_key, file: l.file, contract: l.contract, function: l.function })),
    },
    h2: {
      v1: { rule: STATE_RULES_VERSION, considered: q1.considered, questions: q1.hypotheses.length, by_category: count(rows1, (r) => r.category), not_generated: q1.not_generated },
      v2: { rule: STATE_RULES_VERSION_2, considered: q2.considered, questions: q2.hypotheses.length, by_category: count(rows2, (r) => r.category), by_unfiltered_category: count(rows2, (r) => r.unfiltered_category), by_kind: count(rows2, (r) => r.kind ?? "none"), not_generated: q2.not_generated },
      difference: diff, write_sites: sites,
    },
    h1: { rule: HYPOTHESIS_RULES_VERSION, questions: h1.hypotheses.length, by_category: count(rowsH1, (r) => r.category), not_generated: h1.not_generated },
    experiments: {
      state_sequence: { at2: STATE_SEQUENCE_2.id, at1: STATE_SEQUENCE.id, questions: rows2.length, run: ran2.length, not_run: count(rows2.filter((r) => !r.compile), (r) => r.not_run ?? "?"),
        by_outcome_at2: outcomes(rows2, "at2"), by_outcome_at1: outcomes(rows2, "at1"), by_code_at2: codes(rows2, "at2"), by_code_at1: codes(rows2, "at1"), graded_disagreements: disagreements,
        seconds_at2: secs(rows2, "at2"), seconds_at1: secs(rows2, "at1") },
      two_call: { at2: TWO_CALL_2.id, at1: TWO_CALL.id, questions: rowsH1.length, run: rowsH1.filter((r) => r.experiments.at2).length, not_run: count(rowsH1.filter((r) => !r.compile), (r) => r.not_run ?? "?"),
        by_outcome_at2: outcomes(rowsH1, "at2"), by_outcome_at1: outcomes(rowsH1, "at1"), by_code_at2: codes(rowsH1, "at2"), by_code_at1: codes(rowsH1, "at1"),
        graded_at2: rowsH1.filter((r) => GRADED_TWO.has(r.experiments.at2?.outcome ?? "")).length, graded_at1: rowsH1.filter((r) => GRADED_TWO.has(r.experiments.at1?.outcome ?? "")).length,
        seconds_at2: secs(rowsH1, "at2"), seconds_at1: secs(rowsH1, "at1") },
      compilers_by_file: count(files, (f) => { const c = selectSolc(f.content.toString("utf8"), input.pinnedSolc); return c.ok ? `ok:${c.version}` : c.code; }),
    },
    lessons: lessonsAll,
    demonstration: { rule: "brain_only AND @2 supported AND tools verified AND the second @2 run gives the same outcome, code and observations with tools verified", met: demonstration.length > 0, rows: demonstration,
      label: "DEVELOPMENT evidence even if met: public repository, possibly in training data; not held out, not blind, not a capability claim, not a discovery" },
    predictions: {
      P1: q2.hypotheses.length >= 1,
      P2: brainOnly2 === 0,
      P3: structural.leads.length === 0 && slither.leads.length === 0,
      P4: ran2.length > 0 && notGraded("at2") > gradedN("at2") && notGraded("at1") > gradedN("at1") && top(abst2) === "compile_failed",
      P5: lessons.L3?.verdict !== "helped",
      P6: lessons.L5?.verdict === "helped",
      P7: demonstration.length === 0,
      P8: lessons.L9?.verdict === "no case",
      P9: lessons.L1?.verdict === "no case",
    },
    rows: { h2_v2: rows2, h2_v1: rows1.map(({ experiments: _e, second_run_at2: _s, deterministic: _d, ...r }) => r), h1: rowsH1 },
    seconds_total: Math.round((Date.now() - t0) / 100) / 10,
  };
}

// ------------------------------------------------------------------------------------------------ main
async function main(): Promise<void> {
  const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const DIR = join(ROOT, LOOP3.folder); const OUT = join(DIR, "result.json");
  const clone = process.argv[2];
  const refuse = (why: string): never => { console.error(`[LOOP-3] refused: ${why}`); process.exit(2); };
  if (!clone) refuse(`usage: npx tsx scripts/brain-loop3.ts <clone of ${LOOP3.repository}>`);
  if (existsSync(OUT)) refuse("result.json exists: this measurement is run once");
  const dirty = execFileSync("git", ["-C", ROOT, "status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim();
  if (dirty) refuse(`tracked files differ from the commit; run only on committed code:\n${dirty}`);
  for (const [p, want] of Object.entries(LOOP3.frozen)) { const got = sha256(readFileSync(join(ROOT, p))); if (got !== want) refuse(`${p} is not byte-identical to 88031fc (${got})`); }
  const snap = readClone(clone!); const problems = snapshotProblems(snap);
  if (problems.length) refuse(`the clone is not the pinned snapshot: ${problems.join("; ")}`);
  const image = verifiedTools({ AGENTSMITH_TOOLS_ROOT: process.env["AGENTSMITH_TOOLS_ROOT"]?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image") });
  if (!image.ok) refuse(`no verified tools image: ${image.reason}`);
  const tools = image as VerifiedTools;
  await import("../apps/api/src/engine/tools/tool-host/register.js"); // enables tool execution in this process only
  const timeoutMs = LOOP3.experiment_timeout_ms;
  const deps: Deps = {
    slither: (files) => runSlither({ files, slitherBin: "", solcBin: "", image: tools, timeoutMs: SLITHER_SCAN_DEFAULTS.timeoutMs, totalTimeoutMs: SLITHER_SCAN_DEFAULTS.totalTimeoutMs, maxOutputBytes: SLITHER_SCAN_DEFAULTS.maxOutputBytes }),
    seq1: (i) => runStateSequence({ ...i, image: tools, timeoutMs }), seq2: (i) => runStateSequence2({ ...i, image: tools, timeoutMs }),
    two1: (i) => runTwoCall({ ...i, image: tools, timeoutMs }), two2: (i) => runTwoCall2({ ...i, image: tools, timeoutMs }),
  };
  const frozenRunners = (JSON.parse(readFileSync(join(ROOT, "tsconfig.frozen-runners.json"), "utf8")) as { files?: string[] }).files ?? [];
  const started = new Date().toISOString();
  const m = await measure({ files: snap.files, snapshot: { repository: LOOP3.repository, commit_sha: snap.head, manifest_sha256: solManifestSha256(snap.files) }, frozenRunnerExceptions: frozenRunners, pinnedSolc: [...tools.solc.keys()] }, deps, (s) => console.log(`[LOOP-3] ${s}`));
  writeFileSync(OUT, `${JSON.stringify({
    label: "DEVELOPMENT MEASUREMENT (LOOP-3) on a public repository; nothing adjudicated; supported means an availability change, not a vulnerability; cannot promote anything",
    loop: LOOP3.id, repository: LOOP3.repository, commit: snap.head, tree: snap.tree, sol_files: snap.files.length, sol_manifest_sha256: solManifestSha256(snap.files),
    rules: { path: `${LOOP3.folder}/RULES.md`, sha256: sha256(readFileSync(join(DIR, "RULES.md"))) },
    runner_sha256: sha256(readFileSync(join(ROOT, "scripts/brain-loop3.ts"))), function_id_parser_sha256: sha256(readFileSync(join(ROOT, "apps/api/src/brain/function-id.ts"))),
    agentsmith_commit: execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    tools: { lock_sha256: tools.lockSha256, manifest: tools.manifest }, started, finished: new Date().toISOString(),
    ...m }, null, 1)}\n`);
  console.log(`[LOOP-3] written: ${LOOP3.folder}/result.json`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
