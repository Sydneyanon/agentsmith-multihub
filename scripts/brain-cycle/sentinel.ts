/**
 * Sentinel's independent checks on the Brain's hypotheses and graded results (Stage 3E).
 *
 * Sentinel reads what the Brain produced and the cells it rests on, and returns a verdict per hypothesis with every check written out.
 * It can REJECT a hypothesis or a result; a rejection stays on record with its reasons. It cannot change anything: this module exports
 * pure functions only, imports no writer, and has no access to policies, engine settings, thresholds, candidates or promotion.
 *
 * Checks (fixed, SENTINEL_CHECKS): evidence quality, sample size, duplicates, shared parser, contamination, false positives and misses,
 * unsupported conclusions, baseline, reproducibility.
 */
import type { Cell } from "./cells.js";
import { FAMILY } from "./brain.js";
import type { Grade } from "./experiments.js";
import type { Hypothesis } from "./hypotheses.js";

export const SENTINEL_VERSION = "sentinel-brain-checks/1";
export const SENTINEL_CHECKS = {
  evidence_quality: "every cell the hypothesis cites exists and is not a failed record",
  sample_size: "the graded result rests on at least the preregistered minimum of evaluation units",
  duplicates: "evaluation units with identical source code count once; the minimum must hold after collapsing them",
  shared_parser: "the result is judged against something outside the candidate's own analysis family (Library labels, Slither, Foundry); parser-family engines never confirm each other",
  contamination: "no evaluation unit was declared as seen by the candidate's author before registration; development and evaluation halves do not overlap",
  false_positives_and_misses: "the candidate adds no false positive on a fixed version and loses no reproduced detection",
  unsupported_conclusions: "the hypothesis claims no more than its status: proposed and registered hypotheses claim nothing; only a graded pass can be offered for review",
  beats_baseline: "the graded result beats the frozen baseline by the preregistered rule",
  reproducibility: "grading the same records twice gives the same bytes",
} as const;
export type CheckName = keyof typeof SENTINEL_CHECKS;
export interface Check { check: CheckName; result: "pass" | "fail" | "not_applicable"; detail: string }
export interface SentinelReview {
  hypothesis: string; verdict: "rejected" | "insufficient evidence" | "accepted for the owner's review" | "nothing to review";
  reasons: string[]; checks: Check[];
  cannot: string;
}
const CANNOT = "Sentinel cannot change policies, engine settings, thresholds, candidates or promotion; its verdict is a record for the owner.";

export function sentinelReview(h: Hypothesis, grade: Grade | null, ctx: {
  cells: readonly Cell[]; exposures: ReadonlyArray<{ experiment: string; entries: string[]; what: string }>; minSample: number | null; regrade: Grade | null; half: (entry: string) => "dev" | "eval";
}): SentinelReview {
  const checks: Check[] = []; const add = (check: CheckName, result: Check["result"], detail: string) => checks.push({ check, result, detail });
  const ids = new Set(ctx.cells.map((c) => c.id)); const failed = new Set(ctx.cells.filter((c) => c.state === "failed").map((c) => c.id));
  const cited = h.evidence.cells.map((c) => c.split("#")[0]!);
  const missing = cited.filter((c) => !ids.has(c)); const bad = cited.filter((c) => failed.has(c));
  add("evidence_quality", missing.length || bad.length || !cited.length ? "fail" : "pass", !cited.length ? "the hypothesis cites no cell" : missing.length || bad.length ? `${missing.length} cited cell(s) missing, ${bad.length} failed` : `${cited.length} cited cell(s), all present and valid`);
  if (!grade || grade.result === "not_run") {
    add("unsupported_conclusions", h.status === "proposed" || h.status === "registered" || h.status === "not run" ? "pass" : "fail", `status "${h.status}" claims nothing beyond the evidence of a weakness`);
    for (const c of ["sample_size", "duplicates", "shared_parser", "contamination", "false_positives_and_misses", "beats_baseline", "reproducibility"] as const) add(c, "not_applicable", grade ? `not graded: ${grade.why}` : "no graded result");
    const failedChecks = checks.filter((c) => c.result === "fail");
    return { hypothesis: h.id, verdict: failedChecks.length ? "rejected" : "nothing to review", reasons: failedChecks.map((c) => `${c.check}: ${c.detail}`), checks, cannot: CANNOT };
  }
  const n = grade.eval_units.length; const min = ctx.minSample ?? 1;
  add("sample_size", n >= min ? "pass" : "fail", `${n} evaluation unit(s); the preregistered minimum is ${min}`);
  const distinct = new Set(grade.eval_units.map((u) => grade.eval_sources[u] || u)).size;
  add("duplicates", distinct >= min ? "pass" : "fail", `${n} unit(s), ${distinct} distinct source(s) after collapsing identical code`);
  const outside = grade.judged_by.filter((j) => !/^(structural|weirdness|apex)\b/.test(j));
  const candFamilies = h.engines_affected.map((e) => FAMILY[e as keyof typeof FAMILY] ?? e);
  add("shared_parser", outside.length ? "pass" : "fail", outside.length ? `judged against ${outside.join(", ")}, outside the candidate's family (${[...new Set(candFamilies)].join(", ")})` : "judged only by the candidate's own parser family");
  const exposed = new Set(ctx.exposures.filter((e) => e.experiment === grade.experiment).flatMap((e) => e.entries));
  const hit = grade.eval_units.filter((u) => exposed.has(u.split("/")[0]!)); const wrongHalf = grade.eval_units.filter((u) => ctx.half(u.split("/")[0]!) !== "eval");
  add("contamination", hit.length || wrongHalf.length ? "fail" : "pass", hit.length ? `${hit.length} of ${n} evaluation unit(s) were declared as seen by the author before registration (${hit.slice(0, 4).join(", ")})` : wrongHalf.length ? `${wrongHalf.length} unit(s) are not in the evaluation half` : `no evaluation unit in the declared exposure${ctx.exposures.some((e) => e.experiment === grade.experiment) ? ` (declared: ${ctx.exposures.filter((e) => e.experiment === grade.experiment).map((e) => e.what).join(" ").slice(0, 200)})` : ""}`);
  const e = grade.eval;
  const fpAdded = (e["added_false_positives_on_fixed"] ?? 0) + (e["would_be_supports_fixed"] ?? 0) + Math.max(0, (e["fixed_raised_candidate"] ?? 0) - (e["fixed_raised_baseline"] ?? 0));
  const lost = (e["foundry_supported_apex_anchors_removed"] ?? 0) + (e["regressions"] ?? 0) + Math.max(0, (e["pairs_separated_baseline"] ?? 0) - (e["pairs_separated_candidate"] ?? 0));
  add("false_positives_and_misses", fpAdded || lost ? "fail" : "pass", `${fpAdded} false positive(s) added on fixed versions; ${lost} reproduced detection(s) or separation(s) lost`);
  add("beats_baseline", grade.result === "pass" ? "pass" : "fail", `graded ${grade.result}: ${grade.why}`);
  add("reproducibility", ctx.regrade && JSON.stringify(ctx.regrade) === JSON.stringify(grade) ? "pass" : "fail", ctx.regrade ? (JSON.stringify(ctx.regrade) === JSON.stringify(grade) ? "graded twice from the same records: identical" : "a second grading gave different bytes") : "not regraded");
  const claimOk = h.status === `graded: ${grade.result}`;
  add("unsupported_conclusions", claimOk ? "pass" : "fail", claimOk ? `the hypothesis states its graded result (${grade.result}) and claims nothing more` : `status "${h.status}" does not match the grade "${grade.result}"`);
  const failedChecks = checks.filter((c) => c.result === "fail");
  const onlySample = failedChecks.every((c) => c.check === "sample_size" || c.check === "duplicates" || c.check === "beats_baseline") && grade.result === "insufficient";
  const verdict: SentinelReview["verdict"] = !failedChecks.length ? "accepted for the owner's review" : onlySample ? "insufficient evidence" : "rejected";
  return { hypothesis: h.id, verdict, reasons: failedChecks.map((c) => `${c.check}: ${c.detail}`), checks, cannot: CANNOT };
}
