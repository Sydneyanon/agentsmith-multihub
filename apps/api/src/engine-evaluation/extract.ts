import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Exposure } from "./stats.js";

/**
 * The engine evidence registry generator. It reads committed evaluation records and recomputes every numerator and denominator from
 * them; it never takes a number from prose. Each source below is declared with what the record does not state itself (the set it
 * measures, the exposure at scoring with the register entry that says so, and the date the record entered the repository).
 * `registry.generated.ts` is its output; a unit test regenerates it and fails if the committed file differs, so a value cannot be
 * edited by hand and a changed source file cannot go unnoticed.
 */

export const REGISTRY_VERSION = "engine-evidence-registry/1";

export type Basis = "verified" | "unadjudicated" | "worker_reported";

export interface EvalSet { id: string; description: string; kind: "synthetic_heldout" | "synthetic_benchmark" | "public_labelled" | "real_protocol" }

export interface Measurement {
  id: string;
  component: string;
  metric: string;
  set: EvalSet;
  numerator: number;
  denominator: number;
  clusters: number | null;
  exposure: Exposure;
  exposure_evidence: string;
  basis: Basis;
  engine_version: string;
  recorded_on: string;
  source: { path: string; sha256: string; pointer: string };
  note: string | null;
  /** zero-tolerance gate only: whether the K10 exercise minimum was recorded; null = not recorded / not applicable to this engine. */
  k10_exercise_met: boolean | null;
}

/** A measurement split by a recorded key (class, rule, or stated confidence), each part with its own numerator and denominator. */
export interface Breakdown {
  id: string; kind: "per_class" | "by_rule" | "calibration"; component: string; set: EvalSet; engine_version: string; exposure: Exposure;
  items: Array<{ key: string; numerator: number; denominator: number }>;
  source: { path: string; sha256: string; pointer: string }; note: string;
}
export interface Registry { version: string; measurements: Measurement[]; breakdowns: Breakdown[] }

const SETS: Record<string, EvalSet> = {
  heldout: { id: "heldout", description: "Corpus 1: synthetic, AI-authored single-function contracts (frozen)", kind: "synthetic_heldout" },
  heldout2: { id: "heldout2", description: "Corpus 2: synthetic, AI-authored single-function contracts (frozen)", kind: "synthetic_heldout" },
  heldout3: { id: "heldout3", description: "Corpus 3: synthetic, AI-authored single-function contracts (frozen)", kind: "synthetic_heldout" },
  heldout4: { id: "heldout4", description: "Corpus 4: synthetic, AI-authored single-function contracts (sealed, spent)", kind: "synthetic_heldout" },
  "benchmark-b-v3": { id: "benchmark-b-v3", description: "Benchmark-b v3: synthetic, 8 classes outside the structural analyzer's claimed classes", kind: "synthetic_benchmark" },
  "smartbugs-h2": { id: "smartbugs-h2", description: "SmartBugs-curated @230e649 (public labelled contracts, mostly Solidity 0.4.x), Weirdness set H2", kind: "public_labelled" },
  usx: { id: "usx", description: "scroll-tech/usx-contracts @9e97256 (real protocol, USX investigation 1)", kind: "real_protocol" },
};

const REGISTER = "eval/exposure.json";

/** Structural and baseline scorings on the frozen corpora: the first (single) scoring of each candidate on each corpus. */
const CORPUS_SCORES: Array<{ path: string; component: "structural" | "baseline"; set: string; exposure: Exposure; exposureEvidence: string; version?: string; recordedOn: string }> = [
  { path: "eval/results/heldout-run1-structural.json", component: "structural", set: "heldout", exposure: "blind", exposureEvidence: `${REGISTER}: corpus 1 "blind for candidate 1's first scoring (eval/results/heldout-run1-*)"`, version: "structural analyzer, first scoring on corpus 1 (before candidate registration)", recordedOn: "2026-11-26" },
  { path: "eval/results/heldout2-run1-candidate1-structural.json", component: "structural", set: "heldout2", exposure: "blind", exposureEvidence: `${REGISTER}: heldout2 "blind for candidate 1's single scoring"`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout3-run1-candidate1-structural.json", component: "structural", set: "heldout3", exposure: "blind", exposureEvidence: `${REGISTER}: heldout3 "blind for candidates 1 and 2's single scoring"`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout3-run1-candidate2-structural.json", component: "structural", set: "heldout3", exposure: "blind", exposureEvidence: `${REGISTER}: heldout3 "blind for candidates 1 and 2's single scoring"`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout4-run1-candidate2-structural.json", component: "structural", set: "heldout4", exposure: "blind", exposureEvidence: `${REGISTER}: heldout4 "sealed, scored once (eval/results/heldout4-run1-*)"`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout4-run1-candidate3-structural.json", component: "structural", set: "heldout4", exposure: "blind", exposureEvidence: `${REGISTER}: heldout4 "candidate 3 registered before scoring, scored once"`, recordedOn: "2026-11-26" },
  { path: "eval/results/benchmark-b-v3-structural.json", component: "structural", set: "benchmark-b-v3", exposure: "blind", exposureEvidence: `${REGISTER}: benchmark-b "never tuned against it; v3 scored once"`, recordedOn: "2026-11-27" },
  { path: "eval/results/heldout-run1-baseline.json", component: "baseline", set: "heldout", exposure: "not_recorded", exposureEvidence: `${REGISTER} has no entry for baseline-prototype`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout2-run1-baseline.json", component: "baseline", set: "heldout2", exposure: "not_recorded", exposureEvidence: `${REGISTER} has no entry for baseline-prototype`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout3-run1-baseline.json", component: "baseline", set: "heldout3", exposure: "not_recorded", exposureEvidence: `${REGISTER} has no entry for baseline-prototype`, recordedOn: "2026-11-26" },
  { path: "eval/results/heldout4-run1-baseline.json", component: "baseline", set: "heldout4", exposure: "not_recorded", exposureEvidence: `${REGISTER} has no entry for baseline-prototype`, recordedOn: "2026-11-26" },
];

const SYNTHETIC_CLUSTERS_NOTE = "synthetic single-function cases written by one AI author: no independent codebase clusters are recorded";

type J = Record<string, any>;

function read(root: string, path: string): { text: string; json: J | null; sha256: string } {
  const text = readFileSync(join(root, path), "utf8");
  let json: J | null = null;
  try { json = JSON.parse(text) as J; } catch { /* not JSON */ }
  return { text, json, sha256: createHash("sha256").update(text).digest("hex") };
}

function int(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new Error(`registry: ${what} is not a non-negative integer`);
  return v;
}

/** Candidate name@commit for a scored result file, from eval/candidates.json. */
function candidateVersions(root: string): Map<string, string> {
  const reg = read(root, "eval/candidates.json").json as { candidates: Array<{ name: string; commit: string; scoredResults?: Record<string, string> }> };
  const out = new Map<string, string>();
  for (const c of reg.candidates) for (const f of Object.keys(c.scoredResults ?? {})) out.set(f, `${c.name}@${c.commit.slice(0, 7)}`);
  return out;
}

export function buildRegistry(root: string): Registry {
  const out: Measurement[] = [];
  const versions = candidateVersions(root);
  const add = (m: Omit<Measurement, "id">) => {
    if (m.denominator === 0) return; // a zero denominator is NOT MEASURABLE: nothing is recorded rather than a 0
    out.push({ id: `${m.component}:${m.metric}:${m.set.id}:${m.source.path.split("/").pop()}`, ...m });
  };

  for (const s of CORPUS_SCORES) {
    const f = read(root, s.path);
    const d = f.json!;
    const viaRunner = !d.score;
    const t: J = d.score?.total ?? d.deterministic?.overall;
    const base = `${viaRunner ? "deterministic.overall" : "score.total"}`;
    const tp = int(t.tp, `${s.path} tp`), fp = int(t.fp, `${s.path} fp`), fn = int(t.fn, `${s.path} fn`), tn = int(t.tn, `${s.path} tn`);
    const unlabelled = viaRunner ? null : int(d.score.unlabelledFindings, `${s.path} unlabelledFindings`);
    const version = versions.get(s.path) ?? s.version ?? (d.analyzer?.capability ? `${d.analyzer.capability} @${String(d.analyzer.commit).slice(0, 7)}` : String(d.score?.name ?? s.component));
    const common = { component: s.component, set: SETS[s.set]!, clusters: null, exposure: s.exposure, exposure_evidence: s.exposureEvidence, basis: "verified" as const, engine_version: version, recorded_on: s.recordedOn, k10_exercise_met: null };
    add({ ...common, metric: "recall.strict", numerator: tp, denominator: tp + fn, source: { path: s.path, sha256: f.sha256, pointer: `${base}.tp / (${base}.tp + ${base}.fn)` }, note: `labelled vulnerable cases detected at the labelled location; ${SYNTHETIC_CLUSTERS_NOTE}` });
    add({ ...common, metric: "fdp", numerator: fp, denominator: tp + fp, source: { path: s.path, sha256: f.sha256, pointer: `${base}.fp / (${base}.tp + ${base}.fp)` }, note: `candidates on labelled cases only${unlabelled === null ? "" : `; ${unlabelled} finding(s) on unlabelled code are excluded because no label decides them`}` });
    add({ ...common, metric: "fpr_ctrl", numerator: fp, denominator: fp + tn, source: { path: s.path, sha256: f.sha256, pointer: `${base}.fp / (${base}.fp + ${base}.tn)` }, note: "safe labelled cases of the corpus treated as controls; the K10 exercise rule is defined for execution arms and is not recorded for static analysis" });
  }

  { // structural reproducibility: the benchmark runner's file-order permutation check (one repeat pair)
    const path = "eval/results/benchmark-b-v3-structural.json";
    const f = read(root, path);
    const same = f.json!.deterministic?.reproducibleAcrossFileOrder;
    if (typeof same !== "boolean") throw new Error(`registry: ${path} deterministic.reproducibleAcrossFileOrder missing`);
    add({ component: "structural", metric: "reproducibility", set: SETS["benchmark-b-v3"]!, numerator: same ? 1 : 0, denominator: 1, clusters: null, exposure: "blind", exposure_evidence: `${REGISTER}: benchmark-b "never tuned against it"`, basis: "verified",
      engine_version: `${f.json!.analyzer.capability} @${String(f.json!.analyzer.commit).slice(0, 7)}`, recorded_on: "2026-11-27", source: { path, sha256: f.sha256, pointer: "deterministic.reproducibleAcrossFileOrder (one repeat pair: same inputs, permuted file order)" }, note: null, k10_exercise_met: null });
  }

  { // Weirdness v0 scorecard, held-out set H2: noise per heuristic producer (Weirdness v0's own definition)
    const path = "docs/research-runs/weirdness-v0/scorecard.json";
    const f = read(root, path);
    const cards = f.json!.H2_smartbugs.cards as J;
    const who: Array<[string, string, Exposure, string, string]> = [
      ["weirdness", "weirdness", "blind", `${REGISTER}: weirdness-rules@0 on smartbugs-curated "preregistered held-out set H2 … scored once"`, `weirdness-rules@0 (preregistered ${String(f.json!.preregistration).slice(0, 7)})`],
      ["slither", "slither", "not_recorded", `${REGISTER} has no entry for Slither on smartbugs-curated`, "slither@0.11.3"],
    ];
    for (const [component, card, exposure, evidence, version] of who) {
      const c = cards[card] as J;
      add({ component, metric: "noise", set: SETS["smartbugs-h2"]!, numerator: int(c.noise, `${path} ${card}.noise`), denominator: int(c.found, `${path} ${card}.found`), clusters: null, exposure, exposure_evidence: evidence, basis: "verified",
        engine_version: version, recorded_on: "2026-11-29", source: { path, sha256: f.sha256, pointer: `H2_smartbugs.cards.${card}.noise / .found` }, note: "noise = weakened + questions on negative controls + off target, as preregistered for Weirdness v0; contract clusters not recorded", k10_exercise_met: null });
    }
  }

  { // APEX shadow on USX: coverage, with numerator and denominator as the record states them
    const path = "docs/research-runs/usx-investigation-1/apex-shadow.json";
    const f = read(root, path);
    const o = f.json!.step.output as J;
    for (const [metric, key] of [["coverage.contracts", "contracts_explored"], ["coverage.files", "in_scope_files"]] as const) {
      const c = o.coverage[key] as J;
      add({ component: "apex", metric, set: SETS.usx!, numerator: int(c.numerator, `${path} ${key}.numerator`), denominator: int(c.denominator, `${path} ${key}.denominator`), clusters: 1, exposure: "not_recorded", exposure_evidence: `${REGISTER} has no entry for APEX on USX`, basis: "verified",
        engine_version: String(o.version), recorded_on: "2026-11-29", source: { path, sha256: f.sha256, pointer: `step.output.coverage.${key}` }, note: String(c.meaning), k10_exercise_met: null });
    }
  }

  { // Foundry templates on USX: abstentions and their causes
    const path = "docs/research-runs/usx-investigation-1/reproduction.json";
    const f = read(root, path);
    const results = f.json!.validate_step.results as J[];
    const abstained = results.filter((r) => r.abstained === true);
    const named = abstained.filter((r) => typeof r.code === "string" && r.code !== "other");
    add({ component: "foundry", metric: "abstention.named", set: SETS.usx!, numerator: named.length, denominator: abstained.length, clusters: 1, exposure: "not_recorded", exposure_evidence: `${REGISTER} has no entry for the template reproducer on USX`, basis: "verified",
      engine_version: "template-reproducer@1 (forge 1.5.1)", recorded_on: "2026-11-29", source: { path, sha256: f.sha256, pointer: "validate_step.results[abstained = true].code" },
      note: `${results.length} attempts: ${abstained.length} abstained (${[...new Set(abstained.map((r) => r.code))].sort().join(", ")}), ${results.length - abstained.length} gave a verdict`, k10_exercise_met: null });
  }

  out.sort((a, b) => a.id.localeCompare(b.id));
  return { version: REGISTRY_VERSION, measurements: out, breakdowns: buildBreakdowns(root, versions) };
}

const CLASS_ORDER = ["tx-origin", "access-control", "unchecked-call", "reentrancy", "delegatecall", "initializer", "selfdestruct"];
function buildBreakdowns(root: string, versions: Map<string, string>): Breakdown[] {
  const out: Breakdown[] = [];
  for (const [component, path] of [["structural", "eval/results/heldout4-run1-candidate3-structural.json"], ["baseline", "eval/results/heldout4-run1-baseline.json"]] as const) {
    const f = read(root, path); const pc = f.json!.score.perClass as Record<string, J>;
    out.push({ id: `${component}:per_class:heldout4`, kind: "per_class", component, set: SETS.heldout4!, engine_version: versions.get(path) ?? String(f.json!.score.name),
      exposure: component === "structural" ? "blind" : "not_recorded",
      items: [...CLASS_ORDER.filter((k) => pc[k]), ...Object.keys(pc).filter((k) => !CLASS_ORDER.includes(k)).sort()].map((k) => ({ key: k, numerator: int(pc[k]!.tp, `${path} ${k}.tp`), denominator: int(pc[k]!.tp, `${path} ${k}.tp`) + int(pc[k]!.fn, `${path} ${k}.fn`) })),
      source: { path, sha256: f.sha256, pointer: "score.perClass.<class>.tp / (tp + fn)" }, note: "recall per claimed class on the sealed synthetic corpus; per-class samples are small (4 to 11)" });
  }
  {
    const path = "docs/research-runs/weirdness-v0/scorecard.json"; const f = read(root, path);
    const byRule = f.json!.H2_smartbugs.weirdness_by_rule as Record<string, J>;
    out.push({ id: "weirdness:by_rule:smartbugs-h2", kind: "by_rule", component: "weirdness", set: SETS["smartbugs-h2"]!, engine_version: `weirdness-rules@0 (preregistered ${String(f.json!.preregistration).slice(0, 7)})`, exposure: "blind",
      items: Object.keys(byRule).sort().map((k) => ({ key: k, numerator: int(byRule[k]!.on_target, `${k}.on_target`), denominator: int(byRule[k]!.questions, `${k}.questions`) })),
      source: { path, sha256: f.sha256, pointer: "H2_smartbugs.weirdness_by_rule.<rule>.on_target / .questions" }, note: "questions on target, per rule" });
    // calibration: the strength Weirdness gave each question against whether any check supported it (crytic set; seen, not blind)
    const qs = f.json!.crytic.weirdness_questions as J[];
    const held = (q: J) => q.supportsCross === true || q.supportsSame === true || q.reproduced === "supports";
    out.push({ id: "weirdness:calibration:crytic", kind: "calibration", component: "weirdness", set: { id: "crytic", description: "crytic/not-so-smart-contracts @020dbdb (public examples)", kind: "public_labelled" },
      engine_version: "weirdness-rules@0", exposure: "seen",
      items: ["low", "medium", "high"].map((k) => { const of = qs.filter((q) => q.strength === k); return { key: k, numerator: of.filter(held).length, denominator: of.length }; }),
      source: { path, sha256: f.sha256, pointer: "crytic.weirdness_questions[].strength vs supportsCross | supportsSame | reproduced = supports" },
      note: "stated strength against support by any check; support is not adjudicated correctness" });
  }
  return out;
}

export function renderRegistryModule(r: Registry): string {
  return [
    "// GENERATED by apps/api/src/engine-evaluation/generate-main.ts from committed evaluation records. Do not edit by hand:",
    "// registry.test.ts regenerates it and fails on any difference. Regenerate with `npm run engine:evidence`.",
    'import type { Registry } from "./extract.js";',
    "",
    `export const REGISTRY: Registry = ${JSON.stringify(r, null, 1)};`,
    "",
  ].join("\n");
}
