import type { DependencyManifest } from "../../acquisition/dependencies.js";
import type { ImportFact } from "./shared-model.js";

/**
 * Whether the analysis behind a dossier actually covered the snapshot (`agentsmith-analysis-coverage/2`), as a PURE function of stored
 * records. The status is `complete` only when nothing below is open; every reason it is not is listed with its exact text and with the
 * record it was read from:
 *
 *  - source files DISCOVERED in the sealed snapshot's manifest against source files ANALYSED (read by the parser with no recorded
 *    problem), with the reason for every file that was not;
 *  - import statements: resolved inside the snapshot, resolved into an acquired dependency, or UNRESOLVED (the code behind an unresolved
 *    import was never read, so the analysis is partial);
 *  - dependencies: resolved (acquired at the commit the parent tree pins, content verified) against unresolved, BY REASON (unpinned,
 *    unavailable, disallowed host, missing URL, too large, depth or count limit, package not acquired, package unpinned, remapping target
 *    missing). A missing or unpinned dependency makes the analysis partial whether or not a source imports it; each one says whether an
 *    analysed source imports it;
 *  - features the structural analysis does not model (inline assembly, calls it could not resolve, other not-modelled constructs), each
 *    with its file:line.
 *
 * Provenance texts name the record, not its hash (the hashes are in `architecture.model_sha256`, `shared_model.sha256` and
 * `dependencies.manifest_digest`), so the same analysed content gives the same coverage whichever run produced it.
 *
 * Version 1 said `complete` whenever the parser reported no problem, even when imports were unresolved. Version 2 never does.
 */
export const COVERAGE_SCHEMA = "agentsmith-analysis-coverage/2";

export type ExternalToolCoverage =
  | { tool: "slither"; pinned_version: string; status: "completed"; version: string; solc_version: string; generator: string; leads: number; informational_detections: number; unanchored: number; leads_not_recorded: number }
  | { tool: "slither"; pinned_version: string; status: "abstained"; code: string; detail: string };

export type PartialReasonCode = "parse_problem" | "source_not_analysed" | "unresolved_import" | "dependency_unresolved" | "unsupported_feature" | "model_not_readable" | "external_tool"
  /** a limitation of the dependency manifest not listed as an unresolved dependency: an unreadable config file, an undeclared (unpinned) package */
  | "dependency_limitation"
  /** a dependency acquired with completeness `partial`: some of its paths could not be represented, so they were never read */
  | "dependency_partial"
  /** the run has no dependency stage, but the snapshot declares dependencies (.gitmodules, remappings.txt, package.json) */
  | "dependencies_not_resolved";
export type CoverageSources = {
  /** `.sol` rows of the sealed snapshot's manifest (stored or skipped) */
  discovered: number;
  /** files the parser read with no recorded problem */
  analysed: number;
  not_analysed: Array<{ file: string; reason: string; provenance: string }>;
  provenance: string;
};
export type CoverageImports = {
  status: "computed" | "not_recorded"; total: number; in_snapshot: number; from_dependencies: number;
  unresolved: Array<{ file: string; line: number; import: string; dependency: string | null; reason: string }>;
  provenance: string;
};
export type DependencyKind = "git_submodule" | "package" | "remapping";
export type CoverageDependencies = {
  /** `not_requested`: the run has no dependency stage, so submodules, remappings and packages were not resolved at all */
  status: "resolved" | "partial" | "not_requested" | "not_recorded";
  manifest_digest: string | null;
  resolved: Array<{ name: string; kind: DependencyKind; parent: string; pinned_commit: string | null; version: string | null; content_identity: string | null; provenance: string }>;
  unresolved: Array<{ name: string; kind: DependencyKind; parent: string; pinned_commit: string | null; version: string | null; reason_code: string; reason: string; imported_by_analysed_sources: number; provenance: string }>;
  unresolved_by_reason: Record<string, number>;
  provenance: string;
};
export type CoverageUnsupported = {
  status: "computed" | "not_recorded"; total: number; by_feature: Record<string, number>;
  /** at most 200 are listed; `total` is the full count */
  items: Array<{ feature: string; at: string; reason: string }>;
  provenance: string;
};
export type AnalysisCoverage = {
  schema: typeof COVERAGE_SCHEMA;
  status: "complete" | "partial" | "not_analysable" | "not_analysed";
  /** Solidity files with stored content (the number the analyzer could read) */
  solidity_files: number; contracts: number | null; functions: number | null; problems: string[];
  sources: CoverageSources; imports: CoverageImports; dependencies: CoverageDependencies; unsupported_features: CoverageUnsupported;
  /** why the status is not `complete`: one entry per kind of gap, with how many; empty exactly when the status is `complete` */
  partial_because: Array<{ code: PartialReasonCode; count: number; detail: string }>;
  /** present ONLY for runs created with the optional Slither stage: what the external tool did, or why it abstained */
  external_tools?: ExternalToolCoverage[];
};

export type CoverageInputs = {
  /** every `.sol` row of the analysed snapshot's manifest */
  files: ReadonlyArray<{ path: string; stored: boolean; skip_reason: string | null }>;
  /** the succeeded analysis step's own record; null when no successful analysis step exists */
  analysis: { problems: string[]; contracts: number | null; functions: number | null } | null;
  /** the stored protocol model (re-hashed by the caller): its inputs and its not-modelled list; null when it is not stored or not readable */
  model: { sha256: string; inputs: string[]; unknowns: ReadonlyArray<{ file: string; line: number | null; what: string }> } | null;
  modelUnavailableReason?: string;
  /** import facts and where they come from (the shared model by hash, or derived by the dossier builder from the sealed sources) */
  imports: { facts: readonly ImportFact[]; provenance: string } | null;
  /** the run's recorded dependency manifest; null when the run has no dependency stage; `unreadable` when the stage exists without a usable manifest */
  dependencies: DependencyManifest | null | { unreadable: string };
  /** root-level dependency config files of the snapshot (DEPENDENCY_DECLARING_FILES present); used when the run has no dependency stage */
  declaredDependencyConfig?: readonly string[];
};
/** Root-level files whose presence means the snapshot DECLARES dependencies, so a run that never resolved them cannot be complete. */
export const DEPENDENCY_DECLARING_FILES = [".gitmodules", "remappings.txt", "package.json"] as const;

const featureOf = (what: string): string => /inline assembly/i.test(what) ? "inline-assembly" : /unresolved function/i.test(what) ? "unresolved-call" : /unresolved modifier/i.test(what) ? "unresolved-modifier" : "not-modelled";
const count = (xs: readonly string[]): Record<string, number> => { const o: Record<string, number> = {}; for (const x of [...xs].sort()) o[x] = (o[x] ?? 0) + 1; return o; };

export function deriveCoverage(i: CoverageInputs): AnalysisCoverage {
  const stored = i.files.filter((f) => f.stored).length;
  const noImports: CoverageImports = { status: "not_recorded", total: 0, in_snapshot: 0, from_dependencies: 0, unresolved: [], provenance: "not recorded: no import facts are available" };
  const noDeps = (status: CoverageDependencies["status"], provenance: string): CoverageDependencies => ({ status, manifest_digest: null, resolved: [], unresolved: [], unresolved_by_reason: {}, provenance });
  const noUnsupported = (provenance: string): CoverageUnsupported => ({ status: "not_recorded", total: 0, by_feature: {}, items: [], provenance });
  const empty = (status: "not_analysable" | "not_analysed", problem: string): AnalysisCoverage => ({
    schema: COVERAGE_SCHEMA, status, solidity_files: stored, contracts: null, functions: null, problems: [problem],
    sources: { discovered: i.files.length, analysed: 0, not_analysed: i.files.map((f) => ({ file: f.path, reason: problem, provenance: "repo_snapshot_files" })).slice(0, 500), provenance: "repo_snapshot_files of the analysed snapshot" },
    imports: noImports, dependencies: noDeps("not_recorded", "not recorded: no analysis ran"), unsupported_features: noUnsupported("not recorded: no analysis ran"), partial_because: [],
  });
  if (stored === 0) return empty("not_analysable", "the snapshot contains no Solidity source; this engine analyses Solidity only");
  if (!i.analysis) return empty("not_analysed", "no successful structural-analysis step is recorded for this snapshot");

  const problems = i.analysis.problems;
  const partial: AnalysisCoverage["partial_because"] = [];
  const because = (code: PartialReasonCode, n: number, detail: string) => { if (n > 0) partial.push({ code, count: n, detail }); };

  // ---- sources discovered against sources analysed
  const problemOf = new Map<string, string>();
  for (const p of problems) { const m = /^(.*?\.sol): (.*)$/s.exec(p); if (m && !problemOf.has(m[1]!)) problemOf.set(m[1]!, m[2]!); }
  const inputs = i.model ? new Set(i.model.inputs) : null;
  const not_analysed: CoverageSources["not_analysed"] = [];
  for (const f of i.files) {
    if (!f.stored) not_analysed.push({ file: f.path, reason: `content not stored (${f.skip_reason ?? "skipped"}): the file is in the manifest but was never read`, provenance: "repo_snapshot_files.skip_reason" });
    else if (problemOf.has(f.path)) not_analysed.push({ file: f.path, reason: `parser problem: ${problemOf.get(f.path)}`, provenance: "analyze_structure.output.problems" });
    else if (inputs && !inputs.has(f.path)) not_analysed.push({ file: f.path, reason: "not an input of the stored protocol model", provenance: "inputs of the stored protocol model" });
  }
  const sources: CoverageSources = { discovered: i.files.length, analysed: i.files.length - not_analysed.length, not_analysed: not_analysed.slice(0, 500),
    provenance: inputs ? "repo_snapshot_files against the inputs of the stored protocol model (architecture.model_sha256) and analyze_structure.output.problems" : "repo_snapshot_files against analyze_structure.output.problems (no protocol model is readable, so per-file inputs are not recorded)" };
  because("parse_problem", problems.length, "the parser or the citation check reported problems");
  because("source_not_analysed", not_analysed.filter((n) => !n.reason.startsWith("parser problem")).length, "Solidity files of the snapshot were not read by the analysis");
  if (!i.model) because("model_not_readable", 1, i.modelUnavailableReason ?? "the protocol model is not stored, so the analysed inputs and the not-modelled constructs cannot be listed");

  // ---- imports
  let imports = noImports;
  const importedFrom = new Map<string, number>();
  if (i.imports) {
    const un = i.imports.facts.filter((f) => f.resolution === "unresolved");
    for (const f of un) if (f.dependency) importedFrom.set(f.dependency, (importedFrom.get(f.dependency) ?? 0) + 1);
    imports = { status: "computed", total: i.imports.facts.length, in_snapshot: i.imports.facts.filter((f) => f.resolution === "in_snapshot").length, from_dependencies: i.imports.facts.filter((f) => f.resolution === "dependency").length,
      unresolved: un.slice(0, 500).map((f) => ({ file: f.file, line: f.at[0]?.line_start ?? 0, import: f.path, dependency: f.dependency, reason: f.reason ?? "unresolved" })), provenance: i.imports.provenance };
    because("unresolved_import", un.length, "import statements of the analysed sources name code that is not available; that code was not read");
  } else because("unresolved_import", 1, "import resolution is not recorded for this analysis, so unresolved imports cannot be ruled out");

  // ---- dependencies
  let dependencies: CoverageDependencies;
  if (i.dependencies === null) {
    dependencies = noDeps("not_requested", "the run has no acquire_dependencies stage: submodules, remappings and packages were not resolved (unresolved imports, if any, are listed under imports)");
    const declared = [...(i.declaredDependencyConfig ?? [])].sort();
    if (declared.length) because("dependencies_not_resolved", 1, `the snapshot declares dependencies (${declared.join(", ")}) but the run has no dependency stage, so none of them was resolved or read`);
  }
  else if ("unreadable" in i.dependencies) { dependencies = noDeps("not_recorded", i.dependencies.unreadable); because("dependency_unresolved", 1, i.dependencies.unreadable); }
  else {
    const m = i.dependencies; const prov = `the run's dependency manifest (${m.resolver}; digest in dependencies.manifest_digest)`;
    const resolved: CoverageDependencies["resolved"] = []; const unresolved: CoverageDependencies["unresolved"] = [];
    const parentOf = (d: DependencyManifest["dependencies"][number]) => `${d.parent.repository}@${d.parent.commit_sha}`;
    for (const d of m.dependencies) {
      if (d.status === "acquired") resolved.push({ name: d.path, kind: "git_submodule", parent: parentOf(d), pinned_commit: d.pinned_commit, version: null, content_identity: `tree ${d.tree_sha}, file manifest ${d.manifest_sha256}${d.completeness === "partial" ? " (partial: some paths could not be represented)" : ""}`,
        provenance: `${prov}: pinned by the gitlink of the parent tree; acquired at exactly that commit; stored bytes checked against its git objects` });
      else unresolved.push({ name: d.path, kind: "git_submodule", parent: parentOf(d), pinned_commit: d.pinned_commit, version: null, reason_code: d.status, reason: d.reason ?? d.status, imported_by_analysed_sources: importedFrom.get(d.path) ?? 0, provenance: prov });
    }
    const root = `${m.parent.repository}@${m.parent.commit_sha}`;
    for (const p of m.packages) unresolved.push({ name: p.name, kind: "package", parent: root, pinned_commit: null, version: p.version, reason_code: p.status === "pinned_not_acquired" ? "package_not_acquired" : "package_unpinned", reason: p.reason,
      imported_by_analysed_sources: importedFrom.get(`node_modules/${p.name}`) ?? 0, provenance: `${prov}: package.json${p.pin_established_by ? ` and ${p.pin_established_by}` : ""}` });
    for (const r of m.remappings) if (!r.available && r.resolves_to.kind === "unresolved") unresolved.push({ name: `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`, kind: "remapping", parent: root, pinned_commit: null, version: null, reason_code: "remapping_target_missing",
      reason: "the remapping target is neither in the analysed snapshot nor under a dependency path", imported_by_analysed_sources: 0, provenance: `${prov}: ${r.declared_in}:${r.line}` });
    dependencies = { status: unresolved.length ? "partial" : "resolved", manifest_digest: m.digest, resolved, unresolved, unresolved_by_reason: count(unresolved.map((u) => u.reason_code)), provenance: prov };
    because("dependency_unresolved", unresolved.length, `dependencies were not acquired (${Object.entries(dependencies.unresolved_by_reason).map(([k, v]) => `${k} ${v}`).join(", ")})`);
    // limitations that no unresolved entry above already stands for: unreadable config, and packages a remapping names but package.json does not declare
    const declaredPackages = new Set(m.packages.map((p) => p.name));
    const extra = m.limitations.filter((l) => l.code === "config_unreadable" || (l.code === "package_unpinned" && !declaredPackages.has(l.subject)));
    because("dependency_limitation", extra.length, `the dependency manifest records limitations: ${extra.slice(0, 20).map((l) => `${l.code} ${l.subject} (${l.reason})`).join("; ")}`);
    const partialDeps = m.dependencies.filter((d) => d.status === "acquired" && d.completeness === "partial");
    because("dependency_partial", partialDeps.length, `dependencies acquired only in part (some paths could not be represented and were not read): ${partialDeps.slice(0, 20).map((d) => d.path).join(", ")}`);
    if ((extra.length || partialDeps.length) && dependencies.status === "resolved") dependencies.status = "partial";
  }

  // ---- features the structural analysis does not model
  let unsupported_features: CoverageUnsupported;
  if (!i.model) unsupported_features = noUnsupported(i.modelUnavailableReason ?? "not recorded: the protocol model is not stored");
  else {
    const items = i.model.unknowns.filter((u) => u.line !== null).map((u) => ({ feature: featureOf(u.what), at: `${u.file}:${u.line}`, reason: u.what }));
    unsupported_features = { status: "computed", total: items.length, by_feature: count(items.map((x) => x.feature)), items: items.slice(0, 200), provenance: "not-modelled list of the stored protocol model (architecture.model_sha256; structural analysis)" };
    because("unsupported_feature", items.length, `constructs the structural analysis does not model (${Object.entries(unsupported_features.by_feature).map(([k, v]) => `${k} ${v}`).join(", ")})`);
  }

  return { schema: COVERAGE_SCHEMA, status: partial.length ? "partial" : "complete", solidity_files: stored, contracts: i.analysis.contracts, functions: i.analysis.functions, problems: [...problems],
    sources, imports, dependencies, unsupported_features, partial_because: partial };
}

/** An external tool that did not run to completion on the whole snapshot makes the coverage partial too (used by the Slither stage). */
export function addExternalGap(c: AnalysisCoverage, problem: string): void {
  c.problems.push(problem);
  const e = c.partial_because.find((p) => p.code === "external_tool");
  if (e) e.count += 1; else c.partial_because.push({ code: "external_tool", count: 1, detail: "an external tool requested for this run abstained or did not record everything it reported" });
  if (c.status === "complete") c.status = "partial";
}

export function renderCoverageMarkdown(c: AnalysisCoverage): string {
  const o: string[] = [];
  if (c.status === "complete" || c.status === "partial") {
    o.push(`- Sources: ${c.sources.discovered} discovered, ${c.sources.analysed} analysed${c.sources.not_analysed.length ? `; not analysed: ${c.sources.not_analysed.slice(0, 20).map((n) => `\`${n.file}\` (${n.reason})`).join("; ")}` : ""}.`);
    o.push(c.imports.status === "computed" ? `- Imports: ${c.imports.total} statements; ${c.imports.in_snapshot} in the snapshot, ${c.imports.from_dependencies} in acquired dependencies, **${c.imports.unresolved.length} unresolved**${c.imports.unresolved.length ? `: ${c.imports.unresolved.slice(0, 20).map((u) => `\`${u.file}:${u.line}\` "${u.import}" (${u.reason})`).join("; ")}` : ""}.` : `- Imports: not recorded.`);
    const d = c.dependencies;
    o.push(d.status === "not_requested" ? `- Dependencies: NOT RESOLVED (no dependency stage in this run).` : d.status === "not_recorded" ? `- Dependencies: not recorded (${d.provenance}).`
      : `- Dependencies: ${d.resolved.length} resolved, **${d.unresolved.length} unresolved**${d.unresolved.length ? ` (${Object.entries(d.unresolved_by_reason).map(([k, v]) => `${k} ${v}`).join(", ")}): ${d.unresolved.slice(0, 20).map((u) => `\`${u.name}\` [${u.kind}, ${u.reason_code}${u.imported_by_analysed_sources ? `, imported by ${u.imported_by_analysed_sources} statement(s)` : ", not imported by an analysed source"}]`).join("; ")}` : ""}.`);
    const u = c.unsupported_features;
    o.push(u.status === "computed" ? `- Not modelled by the structural analysis: ${u.total}${u.total ? ` (${Object.entries(u.by_feature).map(([k, v]) => `${k} ${v}`).join(", ")}): ${u.items.slice(0, 12).map((x) => `\`${x.at}\` ${x.reason}`).join("; ")}${u.total > 12 ? "; ..." : ""}` : ""}.` : `- Not modelled by the structural analysis: not recorded.`);
  }
  if (c.partial_because.length) o.push(`- PARTIAL because: ${c.partial_because.map((p) => `${p.code} (${p.count})`).join(", ")}.`);
  return o.join("\n");
}
