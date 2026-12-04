/**
 * The frozen graders of the Stage 5 experiments (preregistration scripts/brain-cycle/prereg/stage5-experiments-1.json).
 *
 * Data (scripts/brain-cycle/stage5/datasets.ts): two public datasets pinned to a commit, labelled by their own authors, never by this
 * project. Sets:
 *   independent  SWC-registry versions that duplicate no Library entry; never run by any candidate, baseline or retrieval before the
 *                preregistration was pushed. The primary set. not-so-smart-contracts was a development input of earlier stages
 *                (PRIOR_DEVELOPMENT) and is reported with the exposed set.
 *   exposed      their vulnerable versions that duplicate a Library entry (SmartBugs-curated, seen in earlier stages), with the fixed
 *                version of the same pair; reported, never graded.
 *   validation   the Library's own evaluation half (SmartBugs-curated, tier T3, synthetic twins): graded as E-V5 for the candidates
 *                whose class matches a Library class; Sentinel can never accept a validation grade on its own.
 *   honeypot     traps whose "vulnerability" is deliberately fake: diagnostic only.
 *
 * Experiments:
 *   E-F5-<x>  each Stage 5 Foundry candidate: detection on independently labelled positives, rejection or abstention on fixed versions,
 *             off-target supports, against the frozen pipeline (Structural + Slither + APEX leads -> frozen templates) on the same files.
 *   E-D5      vulnerable/fixed discrimination on independent pairs: the frozen pipeline alone vs the frozen pipeline plus the candidates.
 *   E-M2      behaviour retrieval (E-M1's method, unchanged) on genuinely unseen queries, against words and random, with a paired
 *             bootstrap 95% interval.
 * The graders refuse to run unless the preregistration and every frozen file hash as registered. Nothing here promotes anything.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CandidateId } from "../../../apps/api/src/engine/reproduction/candidates-stage5.js";
import type { FileRun } from "../../../apps/api/src/engine/reproduction/candidates-stage5-run.js";
import type { ApexSummary } from "../apex.js";
import type { FoundryRecord } from "../foundry.js";
import { evidenceOf } from "../brain.js";
import { randomPrecision, retrieve, type Case } from "../stage4/memory.js";
import type { EvalVersion } from "./datasets.js";

export const PREREG5_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "prereg", "stage5-experiments-1.json");
export const PREREG5_FROZEN = join(dirname(fileURLToPath(import.meta.url)), "..", "prereg", "stage5-experiments-1.frozen.json");
/** sha256 of the registered preregistration; the graders refuse any other bytes (set when it was registered) */
export const PREREG5_SHA256 = "088c042860c2fcb2106cfecc83212c677b7e14a24cbf7b46ab885dbc9f022514";
export const RETRIEVAL_K = 3;
export const BOOTSTRAP = { resamples: 10_000, seed: 5, level: 0.95 } as const;
export const MIN = { positives: 3, m2_queries: 20, m2_pool_class: 3, d5_pairs: 3 } as const;

/** what each candidate is for: the datasets' own labels that make a version a positive (fixed in the preregistration) */
export const TARGET: Readonly<Record<CandidateId, { swc: readonly string[]; nssc: readonly string[]; library: string }>> = {
  "T-REENT@1c": { swc: ["SWC-107"], nssc: ["reentrancy"], library: "reentrancy" },
  "T-TXORIGIN@1c": { swc: ["SWC-115"], nssc: [], library: "access-control" },
  "T-RAND@1c": { swc: ["SWC-120"], nssc: ["bad_randomness"], library: "bad-randomness" },
  "T-DELEGATE@1c": { swc: ["SWC-112"], nssc: [], library: "access-control" },
};
export const CANDIDATES = Object.keys(TARGET) as CandidateId[];

export type SetName = "independent" | "exposed" | "honeypot";
/** datasets this project used as development input before Stage 5 (found in its own records): never independent */
export const PRIOR_DEVELOPMENT: Readonly<Record<string, string[]>> = {
  "not-so-smart-contracts": ["eval/real-runs/not-so-smart-contracts (research runs 1-7: the structural analyzer and the challenge were corrected on it)", "eval/dev/engine-baseline-nssc-1", "eval/dev/brain-h2-nssc-1", "eval/layer1/REGISTRATION.md ('burned dev input')"],
};
export function setOf(v: EvalVersion, all: readonly EvalVersion[]): SetName {
  if (v.confidence === "honeypot") return "honeypot";
  if (PRIOR_DEVELOPMENT[v.dataset]) return "exposed";
  if (v.dup_of) return "exposed";
  if (v.version === "fixed") { const vul = all.find((x) => x.pair === v.pair && x.version === "vulnerable"); if (vul?.dup_of) return "exposed"; }
  return "independent";
}
export function isPositive(id: CandidateId, v: EvalVersion): boolean {
  if (v.version !== "vulnerable" || v.confidence === "honeypot") return false;
  const t = TARGET[id];
  if (v.dataset === "swc-registry") return v.labels.some((l) => l.count > 0 && t.swc.includes(l.swc));
  return t.nssc.includes(v.path.split("/")[0]!);
}
/** a fixed version labelled as free of every weakness (the registry's count 0) */
export const labelledClean = (v: EvalVersion): boolean => v.version === "fixed" && v.labels.length > 0 && v.labels.every((l) => l.count === 0);

// ------------------------------------------------------------------------------------------------ preregistration check
export type Prereg5 = { experiments: Array<{ id: string }>; declared_exposure: Array<{ what: string; experiments: string[] }> };
export function prereg5Check(path = PREREG5_FILE, frozen = PREREG5_FROZEN, expected: string = PREREG5_SHA256): { ok: true; sha256: string; doc: Prereg5 } | { ok: false; reason: string } {
  let raw: Buffer; try { raw = readFileSync(path); } catch { return { ok: false, reason: "the Stage 5 preregistration file is missing" }; }
  const sha = createHash("sha256").update(raw).digest("hex");
  if (sha !== expected) return { ok: false, reason: `the Stage 5 preregistration is ${sha.slice(0, 12)}…, not the registered ${expected.slice(0, 12)}…: nothing was graded` };
  try {
    const root = join(dirname(path), "..", "..", "..");
    const m = JSON.parse(readFileSync(frozen, "utf8")) as { files: Record<string, string> };
    for (const [f, h] of Object.entries(m.files)) { const now = createHash("sha256").update(readFileSync(join(root, f))).digest("hex"); if (now !== h) return { ok: false, reason: `frozen file ${f} changed since registration: nothing was graded` }; }
  } catch (e) { return { ok: false, reason: `the frozen-file manifest could not be checked: ${(e as Error).message.slice(0, 120)}` }; }
  return { ok: true, sha256: sha, doc: JSON.parse(raw.toString("utf8")) as Prereg5 };
}

// ------------------------------------------------------------------------------------------------ the frozen pipeline (baseline) per version
export interface BaselineRun {
  structural: { ok: boolean; classes: string[] };
  slither: { ok: boolean; code: string | null; classes: string[] };
  apex: { state: string; code: string | null; summary: ApexSummary | null };
  foundry: FoundryRecord | null;
}
/** classes the parser and Slither raise, and whether the frozen Foundry templates reproduced anything (evidence rule of Stage 3) */
export function baselineOutcome(b: BaselineRun | null): { raised: string[]; foundry_supports: Array<{ anchor: string; template: string | null; cls: string }>; foundry_anchors: number } {
  if (!b) return { raised: [], foundry_supports: [], foundry_anchors: 0 };
  const raised = [...new Set([...b.structural.classes, ...b.slither.classes])].sort();
  const leads = b.foundry?.leads ?? [];
  return { raised, foundry_supports: leads.filter((l) => evidenceOf(l)).map((l) => ({ anchor: `${l.anchor.contract}.${l.anchor.function}`, template: l.template, cls: l.anchor.cls })), foundry_anchors: leads.length };
}

// ------------------------------------------------------------------------------------------------ E-F5
export type GradeResult = "pass" | "fail" | "insufficient" | "not_run";
export interface Grade5 { experiment: string; hypothesis: string; candidate: string; prereg_sha256: string; result: GradeResult; why: string; figures: Record<string, unknown>; units: Array<Record<string, unknown>>; judged_by: string[] }
export interface VersionRuns { v: EvalVersion; set: SetName; candidates: Partial<Record<CandidateId, Pick<FileRun, "outcome" | "code">>>; baseline: BaselineRun | null }

export function gradeF5(id: CandidateId, runs: readonly VersionRuns[], sha: string): Grade5 {
  const ind = runs.filter((r) => r.set === "independent");
  const out = (r: VersionRuns) => r.candidates[id]?.outcome ?? "not_run";
  const pos = ind.filter((r) => isPositive(id, r.v)); const tp = pos.filter((r) => out(r) === "supports");
  const fixed = ind.filter((r) => r.v.version === "fixed"); const fixedSupports = fixed.filter((r) => out(r) === "supports");
  const offTarget = ind.filter((r) => r.v.version === "vulnerable" && !isPositive(id, r.v) && out(r) === "supports");
  const baseTp = pos.filter((r) => baselineOutcome(r.baseline).foundry_supports.length > 0);
  const baseRaised = pos.filter((r) => baselineOutcome(r.baseline).raised.includes(TARGET[id].library));
  const datasets = [...new Set(pos.map((r) => r.v.dataset))]; const tpDatasets = [...new Set(tp.map((r) => r.v.dataset))];
  const pairs = pos.filter((r) => r.v.pair).map((r) => ({ vul: r, fix: ind.find((x) => x.v.pair === r.v.pair && x.v.version === "fixed") })).filter((p) => p.fix);
  const disc = pairs.filter((p) => out(p.vul) === "supports" && out(p.fix!) !== "supports");
  const precision = tp.length + offTarget.length ? tp.length / (tp.length + offTarget.length) : null;
  const figures = {
    positives: pos.length, positives_by_dataset: Object.fromEntries(datasets.map((d) => [d, pos.filter((r) => r.v.dataset === d).length])),
    supports_on_positives: tp.length, missed: pos.length - tp.length, missed_outcomes: count(pos.filter((r) => out(r) !== "supports").map((r) => `${out(r)} ${r.candidates[id]?.code ?? ""}`.trim())),
    fixed_versions: fixed.length, supports_on_fixed: fixedSupports.length, fixed_outcomes: count(fixed.map((r) => out(r))),
    off_target_supports: offTarget.length, off_target_units: offTarget.map((r) => r.v.id), precision,
    target_pairs: pairs.length, pairs_discriminated: disc.length,
    baseline_foundry_supports_on_positives: baseTp.length, baseline_raised_target_class_on_positives: baseRaised.length,
    validation_note: "the Library validation half and the exposed set are reported separately, never graded",
  };
  let result: GradeResult; let why: string;
  if (!ind.some((r) => r.candidates[id])) { result = "not_run"; why = "the candidate was not run on the independent set"; }
  else if (fixedSupports.length) { result = "fail"; why = `${fixedSupports.length} support(s) on fixed versions (${fixedSupports.map((r) => r.v.id).join(", ")})`; }
  else if (pos.length < MIN.positives) { result = "insufficient"; why = `${pos.length} independent positive(s); the preregistration needs ${MIN.positives}`; }
  else if (tp.length >= Math.ceil(pos.length / 2) && tp.length > baseTp.length && (precision ?? 0) >= 0.5 && tpDatasets.length === datasets.length) {
    result = "pass"; why = `${tp.length}/${pos.length} positives supported (baseline ${baseTp.length}); in every dataset with positives (${tpDatasets.join(", ")}); precision ${precision?.toFixed(2)}; 0 supports on ${fixed.length} fixed versions`;
  } else { result = "fail"; why = `${tp.length}/${pos.length} positives supported (need ${Math.ceil(pos.length / 2)} and more than the baseline's ${baseTp.length}); datasets with a support ${tpDatasets.join(", ") || "none"} of ${datasets.join(", ")}; precision ${precision === null ? "n/a" : precision.toFixed(2)} (need 0.5)`; }
  return { experiment: `E-F5-${id.slice(2, id.indexOf("@"))}`, hypothesis: `H-FOUNDRY-${id.slice(2, id.indexOf("@"))}`, candidate: id, prereg_sha256: sha, result, why, figures,
    units: ind.map((r) => ({ id: r.v.id, sha256: r.v.sha256, version: r.v.version, positive: isPositive(id, r.v), outcome: out(r), code: r.candidates[id]?.code ?? null })).sort((a, b) => String(a.id).localeCompare(String(b.id))),
    judged_by: ["dataset labels (SWC-registry YAML, not-so-smart-contracts folders)", "foundry execution", "fixed versions", "frozen pipeline baseline"] };
}

// ------------------------------------------------------------------------------------------------ E-V5 (validation: the Library evaluation half)
export interface ValidationRow { entry: string; class: string; source: string; version: "vulnerable" | "fixed"; candidates: Partial<Record<CandidateId, { outcome: string; code: string }>> }
/** candidates graded on the Library evaluation half (never run by a candidate before registration; labels SmartBugs-curated tier T3 or synthetic) */
export const VALIDATED_CANDIDATES: readonly CandidateId[] = ["T-REENT@1c", "T-RAND@1c"];
export function gradeV5(id: CandidateId, rows: readonly ValidationRow[], sha: string): Grade5 {
  const cls = TARGET[id].library; const out = (r: ValidationRow) => r.candidates[id]?.outcome ?? "not_run";
  const pos = rows.filter((r) => r.version === "vulnerable" && r.class === cls && r.source !== "synthetic"); const tp = pos.filter((r) => out(r) === "supports");
  const fixed = rows.filter((r) => r.version === "fixed"); const fixedSupports = fixed.filter((r) => out(r) === "supports");
  const off = rows.filter((r) => r.version === "vulnerable" && r.class !== cls && out(r) === "supports");
  const precision = tp.length + off.length ? tp.length / (tp.length + off.length) : null;
  const figures = { positives: pos.length, supports_on_positives: tp.length, recall: pos.length ? Math.round((tp.length / pos.length) * 1000) / 1000 : null, missed_outcomes: count(pos.filter((r) => out(r) !== "supports").map((r) => `${out(r)} ${r.candidates[id]?.code ?? ""}`.trim())),
    fixed_versions: fixed.length, supports_on_fixed: fixedSupports.length, off_target_supports: off.length, off_target_units: off.map((r) => `${r.entry} (${r.class})`), precision, positives_by_dataset: { "library-eval-half": pos.length }, labels: "SmartBugs-curated (tier T3); fixed versions are synthetic twins" };
  let result: GradeResult; let why: string;
  if (!rows.length) { result = "not_run"; why = "not run"; }
  else if (fixedSupports.length) { result = "fail"; why = `${fixedSupports.length} support(s) on fixed versions`; }
  else if (pos.length < 5) { result = "insufficient"; why = `${pos.length} positives; need 5`; }
  else if (tp.length / pos.length >= 0.25 && (precision ?? 0) >= 0.5) { result = "pass"; why = `recall ${tp.length}/${pos.length} (need 0.25), precision ${precision?.toFixed(2)} (need 0.5), 0 fixed supports; frozen Foundry has no ${cls} template (baseline 0 by construction)`; }
  else { result = "fail"; why = `recall ${tp.length}/${pos.length} (need 0.25); precision ${precision === null ? "n/a" : precision.toFixed(2)} (need 0.5)`; }
  return { experiment: `E-V5-${id.slice(2, id.indexOf("@"))}`, hypothesis: `H-FOUNDRY-${id.slice(2, id.indexOf("@"))} (validation)`, candidate: id, prereg_sha256: sha, result, why, figures,
    units: rows.map((r) => ({ id: `${r.entry}/${r.version}`, class: r.class, outcome: out(r), positive: r.version === "vulnerable" && r.class === cls && r.source !== "synthetic" })).sort((a, b) => a.id.localeCompare(b.id)),
    judged_by: ["SmartBugs-curated labels (tier T3)", "foundry execution", "synthetic fixed twins"] };
}

// ------------------------------------------------------------------------------------------------ E-D5
export function gradeD5(runs: readonly VersionRuns[], sha: string): Grade5 {
  const ind = runs.filter((r) => r.set === "independent");
  const pairs = ind.filter((r) => r.v.version === "vulnerable" && r.v.pair && r.v.classes.length).map((r) => ({ vul: r, fix: ind.find((x) => x.v.pair === r.v.pair && x.v.version === "fixed")! })).filter((p) => p.fix);
  const base = (r: VersionRuns) => baselineOutcome(r.baseline).foundry_supports.length > 0;
  const cand = (r: VersionRuns) => CANDIDATES.some((c) => r.candidates[c]?.outcome === "supports");
  const both = (r: VersionRuns) => base(r) || cand(r);
  const separated = (f: (r: VersionRuns) => boolean) => pairs.filter((p) => f(p.vul) && !f(p.fix));
  const b = separated(base); const c = separated(both);
  const candFixed = pairs.filter((p) => cand(p.fix)); const baseFixed = pairs.filter((p) => base(p.fix));
  const figures = { labelled_pairs: pairs.length, baseline_separated: b.length, with_candidates_separated: c.length, gained: c.filter((p) => !b.includes(p)).map((p) => p.vul.v.pair), lost: b.filter((p) => !c.includes(p)).map((p) => p.vul.v.pair),
    candidate_supports_on_fixed: candFixed.map((p) => p.fix.v.id), baseline_supports_on_fixed: baseFixed.map((p) => p.fix.v.id),
    per_pair: pairs.map((p) => ({ pair: p.vul.v.pair, classes: p.vul.v.classes, baseline: [base(p.vul), base(p.fix)], with_candidates: [both(p.vul), both(p.fix)] })) };
  let result: GradeResult; let why: string;
  if (pairs.length < MIN.d5_pairs) { result = "insufficient"; why = `${pairs.length} labelled independent pairs; need ${MIN.d5_pairs}`; }
  else if (candFixed.length) { result = "fail"; why = `the candidates support ${candFixed.length} fixed version(s)`; }
  else if (c.length - b.length >= 2) { result = "pass"; why = `${c.length} of ${pairs.length} pairs separated with the candidates vs ${b.length} by the frozen pipeline alone`; }
  else { result = "fail"; why = `${c.length} of ${pairs.length} pairs separated with the candidates vs ${b.length} by the frozen pipeline alone (need +2)`; }
  return { experiment: "E-D5", hypothesis: "H-BRAIN-DISCRIMINATION", candidate: "frozen pipeline + Stage 5 candidates", prereg_sha256: sha, result, why, figures, units: pairs.map((p) => ({ pair: p.vul.v.pair, vul: p.vul.v.sha256, fix: p.fix.v.sha256 })), judged_by: ["dataset labels", "foundry execution", "fixed versions"] };
}

// ------------------------------------------------------------------------------------------------ E-M2
/** deterministic PRNG (mulberry32) so the interval is the same bytes on every run */
export function mulberry32(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** paired percentile bootstrap of the mean difference */
export function pairedBootstrap(a: readonly number[], b: readonly number[], opts: { resamples: number; seed: number; level: number } = BOOTSTRAP): { mean: number; lo: number; hi: number } {
  const n = a.length; if (!n || n !== b.length) return { mean: 0, lo: 0, hi: 0 };
  const d = a.map((x, i) => x - b[i]!); const mean = d.reduce((s, x) => s + x, 0) / n; const rnd = mulberry32(opts.seed); const ms: number[] = [];
  for (let r = 0; r < opts.resamples; r++) { let s = 0; for (let i = 0; i < n; i++) s += d[Math.floor(rnd() * n)]!; ms.push(s / n); }
  ms.sort((x, y) => x - y); const q = (p: number) => ms[Math.min(ms.length - 1, Math.max(0, Math.floor(p * ms.length)))]!;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return { mean: r3(mean), lo: r3(q((1 - opts.level) / 2)), hi: r3(q(1 - (1 - opts.level) / 2)) };
}
export function m2Queries(qs: readonly Case[], pool: readonly Case[]): Case[] {
  const per = count(pool.map((c) => c.class)) as Record<string, number>;
  return qs.filter((q) => q.class && q.class !== "other" && (per[q.class] ?? 0) >= MIN.m2_pool_class);
}
export function gradeM2(queries: readonly Case[], pool: readonly Case[], sha: string): Grade5 {
  const qs = m2Queries(queries, pool);
  const rows = qs.map((q) => {
    const nb = retrieve(q, pool, RETRIEVAL_K, "behaviour", true); const nw = retrieve(q, pool, RETRIEVAL_K, "words", true);
    return { id: q.id, class: q.class, behaviour: nb.filter((n) => n.class === q.class).length / RETRIEVAL_K, words: nw.filter((n) => n.class === q.class).length / RETRIEVAL_K, random: randomPrecision(q, pool, true), top: nb.map((n) => n.entry) };
  });
  const mean = (k: "behaviour" | "words" | "random") => rows.length ? Math.round((rows.reduce((s, r) => s + r[k], 0) / rows.length) * 1000) / 1000 : 0;
  const vsWords = pairedBootstrap(rows.map((r) => r.behaviour), rows.map((r) => r.words)); const vsRandom = pairedBootstrap(rows.map((r) => r.behaviour), rows.map((r) => r.random), { ...BOOTSTRAP, seed: BOOTSTRAP.seed + 1 });
  const byClass: Record<string, { queries: number; behaviour: number; words: number; random: number }> = {};
  for (const r of rows) { const c = (byClass[r.class] ??= { queries: 0, behaviour: 0, words: 0, random: 0 }); c.queries++; c.behaviour += r.behaviour; c.words += r.words; c.random += r.random; }
  for (const c of Object.values(byClass)) { c.behaviour = Math.round((c.behaviour / c.queries) * 1000) / 1000; c.words = Math.round((c.words / c.queries) * 1000) / 1000; c.random = Math.round((c.random / c.queries) * 1000) / 1000; }
  const figures = { queries: rows.length, precision_at_3: { behaviour: mean("behaviour"), words: mean("words"), random: mean("random") }, behaviour_minus_words: vsWords, behaviour_minus_random: vsRandom, bootstrap: BOOTSTRAP, by_class: byClass };
  let result: GradeResult; let why: string;
  if (rows.length < MIN.m2_queries) { result = "insufficient"; why = `${rows.length} unseen queries; need ${MIN.m2_queries}`; }
  else if (vsWords.lo > 0 && vsRandom.lo > 0) { result = "pass"; why = `behaviour - words ${vsWords.mean} [${vsWords.lo}, ${vsWords.hi}] and behaviour - random ${vsRandom.mean} [${vsRandom.lo}, ${vsRandom.hi}] both exclude 0`; }
  else { result = "fail"; why = `behaviour - words ${vsWords.mean} [${vsWords.lo}, ${vsWords.hi}]; behaviour - random ${vsRandom.mean} [${vsRandom.lo}, ${vsRandom.hi}]; both lower bounds must exceed 0`; }
  return { experiment: "E-M2", hypothesis: "H-MEMORY-BEHAVIOUR (E-M1 retested on unseen code)", candidate: "behaviour-features/1 retrieval (unchanged)", prereg_sha256: sha, result, why, figures, units: rows, judged_by: ["dataset labels", "words null", "random null"] };
}

// ------------------------------------------------------------------------------------------------ APEX exploration categories
export const APEX_CATEGORIES = ["explored", "could_not_deploy", "no_entry_point", "insufficient_evidence", "potential_invariant_violation", "independently_reproduced"] as const;
export type ApexCategory = (typeof APEX_CATEGORIES)[number];
/**
 * One category per deployable contract, most specific first:
 *   independently_reproduced: a violation whose function a frozen Foundry template reproduced with evidence (a non-APEX lead as well);
 *   potential_invariant_violation: APEX reported a violation (unvalidated: never a vulnerability on its own);
 *   explored: explored, no violation, at least half the statements reached and no abstention on it;
 *   insufficient_evidence: explored, but under half the statements reached, or an abstention on a feature, or skipped for budget, or the engine failed;
 *   could_not_deploy: abstained at deployment; no_entry_point: no state-changing entry point.
 */
export function apexCategories(s: ApexSummary | null, foundry: FoundryRecord | null, reached: (contract: string) => { reached: number; total: number } | null = () => null, abstainedOn: (contract: string) => number = () => 0): Array<{ contract: string; status: string; category: ApexCategory }> {
  if (!s) return [];
  const reproduced = new Set((foundry?.leads ?? []).filter((l) => evidenceOf(l)).map((l) => `${l.anchor.contract}.${l.anchor.function}`));
  return s.contracts.map((c) => {
    const vs = s.violations.filter((v) => v.contract === c.contract);
    let category: ApexCategory;
    if (c.status === "abstained_at_deployment") category = "could_not_deploy";
    else if (c.status === "no_entry_points") category = "no_entry_point";
    else if (c.status !== "explored") category = "insufficient_evidence";
    else if (vs.some((v) => reproduced.has(`${v.contract}.${v.function}`))) category = "independently_reproduced";
    else if (vs.length) category = "potential_invariant_violation";
    else { const r = reached(c.contract); category = (r && r.total && r.reached / r.total < 0.5) || abstainedOn(c.contract) > 0 ? "insufficient_evidence" : "explored"; }
    return { contract: c.contract, status: c.status, category };
  });
}

// ------------------------------------------------------------------------------------------------ Sentinel (Stage 5)
export const SENTINEL5_VERSION = "sentinel-stage5-checks/1";
export const SENTINEL5_CHECKS = {
  registered: "graded under the registered preregistration with every frozen file unchanged",
  sample_size: "the result rests on at least the preregistered minimum of independent units",
  unseen: "every graded unit is in the independent set: duplicates of the Library, honeypots and development data are not graded",
  independent_judge: "labels come from the datasets' own authors; execution or a null judges the candidate, never the candidate's author",
  fixed_versions: "no support on a fixed version (a fixed version labelled clean must be rejected or abstained on)",
  beats_baseline: "the result beats the frozen pipeline and every null under the preregistered rule",
  replication: "the effect holds in each independent dataset that has positives, not in one only",
  uncertainty: "a retrieval claim carries a paired interval that excludes zero",
  real_world: "teaching and benchmark contracts are not real-world evidence; a support is a measurement, never a confirmed vulnerability",
  reproducibility: "grading the same records twice gives the same bytes",
} as const;
export interface Review5 { experiment: string; candidate: string; verdict: "rejected" | "insufficient evidence" | "accepted for the owner's review" | "not graded"; promotable: false; reasons: string[]; checks: Array<{ check: keyof typeof SENTINEL5_CHECKS; result: "pass" | "fail" | "not_applicable"; detail: string }>; cannot: string }
const CANNOT = "Sentinel cannot change a policy, setting, threshold, candidate or promotion; the Brain cannot approve its own improvement. A verdict is a record for the owner. No outcome here promotes anything.";
export function review5(g: Grade5, regrade: Grade5 | null, registered: boolean): Review5 {
  const checks: Review5["checks"] = []; const add = (check: keyof typeof SENTINEL5_CHECKS, result: "pass" | "fail" | "not_applicable", detail: string) => checks.push({ check, result, detail });
  if (g.result === "not_run") return { experiment: g.experiment, candidate: g.candidate, verdict: "not graded", promotable: false, reasons: [g.why], checks, cannot: CANNOT };
  const f = g.figures as Record<string, unknown>;
  add("registered", registered ? "pass" : "fail", registered ? `preregistration ${g.prereg_sha256.slice(0, 12)}…` : "not under the registered preregistration");
  const n = g.experiment === "E-M2" ? Number(f["queries"]) : g.experiment === "E-D5" ? Number(f["labelled_pairs"]) : Number(f["positives"]);
  const min = g.experiment === "E-M2" ? MIN.m2_queries : g.experiment === "E-D5" ? MIN.d5_pairs : g.experiment.startsWith("E-V5") ? 5 : MIN.positives;
  add("sample_size", n >= min ? "pass" : "fail", `${n} unit(s); minimum ${min}`);
  if (g.experiment.startsWith("E-V5")) add("unseen", "fail", "the Library evaluation half: unseen by the candidates, but its aggregate was graded in Stages 3 and 4 and its labels are tier T3; a validation pass needs the independent set to agree");
  else add("unseen", "pass", "graders read the independent set only (setOf: SWC-registry, no Library duplicate, no prior development dataset, no honeypot)");
  add("independent_judge", "pass", `judged by ${g.judged_by.join("; ")}`);
  if (g.experiment === "E-M2") { add("fixed_versions", "not_applicable", "retrieval adds no claim"); }
  else { const s = g.experiment === "E-D5" ? (f["candidate_supports_on_fixed"] as string[]).length : Number(f["supports_on_fixed"]); add("fixed_versions", s ? "fail" : "pass", `${s} support(s) on fixed versions`); }
  add("beats_baseline", g.result === "pass" ? "pass" : "fail", `graded ${g.result}: ${g.why}`);
  if (g.experiment.startsWith("E-F5")) { const by = f["positives_by_dataset"] as Record<string, number>; add("replication", g.result === "pass" ? "pass" : Object.keys(by).length < 2 ? "fail" : "fail", `positives by dataset ${JSON.stringify(by)}; the pass rule requires a support in each`); }
  else add("replication", "not_applicable", "one pooled set");
  if (g.experiment === "E-M2") { const w = f["behaviour_minus_words"] as { lo: number; hi: number; mean: number }; add("uncertainty", w.lo > 0 ? "pass" : "fail", `behaviour - words ${w.mean} [${w.lo}, ${w.hi}]`); }
  else add("uncertainty", "not_applicable", "counts, each unit listed");
  add("real_world", "pass", "SWC-registry and not-so-smart-contracts are teaching and benchmark contracts (a few taken from incidents); any support is a measurement");
  add("reproducibility", regrade && JSON.stringify(regrade) === JSON.stringify(g) ? "pass" : "fail", regrade ? (JSON.stringify(regrade) === JSON.stringify(g) ? "graded twice: identical" : "a second grading differed") : "not regraded");
  const failed = checks.filter((c) => c.result === "fail");
  const evidenceOnly = failed.every((c) => ["sample_size", "beats_baseline", "replication", "uncertainty", "unseen"].includes(c.check));
  const verdict: Review5["verdict"] = !failed.length ? "accepted for the owner's review" : g.result === "insufficient" || (evidenceOnly && g.result !== "fail") ? "insufficient evidence" : "rejected";
  return { experiment: g.experiment, candidate: g.candidate, verdict, promotable: false, reasons: failed.map((c) => `${c.check}: ${c.detail}`), checks, cannot: CANNOT };
}

export function count(xs: readonly string[]): Record<string, number> { const m: Record<string, number> = {}; for (const x of xs) m[x] = (m[x] ?? 0) + 1; return Object.fromEntries(Object.entries(m).sort()); }
