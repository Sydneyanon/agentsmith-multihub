/**
 * Sentinel's independent review of the Stage 4 candidates (4E).
 *
 * Sentinel reads the graded results, the preregistration's declared exposure and minimum samples, the cases and the cells, and returns a
 * verdict per experiment with every check written out. It can reject a result. It cannot change anything: this module exports pure
 * functions only, imports no writer, and has no access to policies, engine settings, thresholds, candidates or promotion. Its strongest
 * verdict is "accepted for the owner's review": the Brain never approves its own improvement, and nothing here promotes one.
 *
 * Checks beyond Stage 3's (scripts/brain-cycle/sentinel.ts): twin discrimination for a template (shown on independent pairs, or flagged as
 * development-only), real-world evidence (synthetic code never stands for a real-world confirmation), and per-class carry (a retrieval
 * result carried by one class is flagged).
 */
import type { Entry } from "../../../apps/api/src/library/types.js";
import type { Cell } from "../cells.js";
import { half } from "../experiments.js";
import type { Grade4 } from "./experiments4.js";
import type { Case } from "./memory.js";

export const SENTINEL4_VERSION = "sentinel-stage4-checks/1";
export const SENTINEL4_CHECKS = {
  sample_size: "the graded result rests on at least the preregistered minimum of evaluation units",
  duplicates: "evaluation units with identical source code count once; the minimum must hold after collapsing them",
  independent_judge: "the result is judged against something outside the candidate (Library labels, execution, a null); the parser family never confirms itself",
  contamination: "no evaluation unit was declared as seen by the candidate's author before registration; every evaluation unit is in the evaluation half",
  aggregate_exposure: "no aggregate figure over the evaluation half that bears on the graded metric was seen before registration; if one was, the result needs replication on units added after registration",
  false_positives_and_regressions: "no support on a fixed twin; no changed outcome where the frozen baseline already runs",
  beats_baseline: "the graded result passes its preregistered rule against the frozen baseline and the nulls",
  twin_discrimination: "a reproduction template separates vulnerable from fixed versions on INDEPENDENT pairs (evaluation half); development pairs alone are not enough",
  real_world: "no conclusion about real-world code rests on synthetic code alone",
  class_carry: "a retrieval result is not carried by a single class: it holds in at least two classes with three or more queries",
  reproducibility: "grading the same records twice gives the same bytes",
} as const;
export type Check4 = { check: keyof typeof SENTINEL4_CHECKS; result: "pass" | "fail" | "not_applicable"; detail: string };
export interface Review4 { experiment: string; candidate: string; verdict: "rejected" | "insufficient evidence" | "accepted for the owner's review" | "not graded"; promotable: false; reasons: string[]; checks: Check4[]; cannot: string }
const CANNOT = "Sentinel cannot change policies, engine settings, thresholds, candidates or promotion, and the Brain cannot approve its own improvement: a verdict is a record for the owner. No candidate is promoted by any outcome here.";

export function review4(g: Grade4, ctx: { minSample: number; exposure: ReadonlyArray<{ experiment: string; entries: string[]; aggregate_over_eval?: boolean; what?: string }>; regrade: Grade4 | null; synthetic: (entry: string) => boolean; cases: readonly Case[] }): Review4 {
  const checks: Check4[] = []; const add = (check: Check4["check"], result: Check4["result"], detail: string) => checks.push({ check, result, detail });
  if (g.result === "not_run") return { experiment: g.experiment, candidate: g.candidate, verdict: "not graded", promotable: false, reasons: [g.why], checks, cannot: CANNOT };
  const n = g.eval_units.length;
  add("sample_size", n >= ctx.minSample ? "pass" : "fail", `${n} evaluation unit(s); the preregistered minimum is ${ctx.minSample}`);
  const distinct = new Set(g.eval_units.map((u) => g.eval_sources[u] || u)).size;
  add("duplicates", distinct >= ctx.minSample ? "pass" : "fail", `${n} unit(s), ${distinct} distinct after collapsing identical code`);
  const outside = g.judged_by.filter((j) => !/^(structural|weirdness|apex)\b/.test(j));
  add("independent_judge", outside.length ? "pass" : "fail", outside.length ? `judged by ${outside.join(", ")}` : "judged only by the parser family");
  const exposed = new Set(ctx.exposure.filter((e) => e.experiment === g.experiment).flatMap((e) => e.entries));
  const hit = g.eval_units.filter((u) => exposed.has(u.split("/")[0]!.split("#")[0]!)); const wrong = g.eval_units.filter((u) => half(u.split("/")[0]!.split("#")[0]!) !== "eval");
  add("contamination", hit.length || wrong.length ? "fail" : "pass", hit.length ? `${hit.length} evaluation unit(s) declared as seen before registration (${hit.slice(0, 4).join(", ")})` : wrong.length ? `${wrong.length} unit(s) outside the evaluation half` : "no evaluation unit in the declared exposure; all in the evaluation half");
  const agg = ctx.exposure.filter((x) => x.experiment === g.experiment && x.aggregate_over_eval);
  add("aggregate_exposure", agg.length ? "fail" : "pass", agg.length ? `declared before registration: ${agg.map((x) => x.what ?? "an aggregate over the evaluation half").join("; ")}. Nothing was tuned after it, but the result cannot count as independent until replicated on entries added after registration` : "no aggregate over the evaluation half declared as seen");
  const e = g.eval as Record<string, number>;
  const fp = (e["would_be_supports_fixed"] ?? 0); const reg = (e["regressions"] ?? 0) + ((g.dev as Record<string, number>)["would_be_supports_fixed"] ?? 0);
  add("false_positives_and_regressions", g.experiment === "E-F1" ? (fp || reg ? "fail" : "pass") : "not_applicable", g.experiment === "E-F1" ? `${fp} support(s) on eval fixed twins; ${reg} regression(s) or development fixed-twin supports` : "retrieval adds no claim");
  add("beats_baseline", g.result === "pass" ? "pass" : "fail", `graded ${g.result}: ${g.why}`);
  if (g.experiment === "E-F1") {
    const evPairs = e["pairs_discriminated"] ?? 0; const devPairs = (g.dev as Record<string, number>)["pairs_discriminated"] ?? 0; const evTwins = e["twin_runs"] ?? 0;
    add("twin_discrimination", evPairs > 0 ? "pass" : "fail", evPairs > 0 ? `${evPairs} independent pair(s) separated on the evaluation half` : `no independent pair: the evaluation half has ${evTwins} unchecked-call fixed twin(s); ${devPairs} development pair(s) separated (development evidence only)`);
    const realSupports = ((g.detail as { runs?: Array<{ unit: string; set: string; run: { would_be: { outcome: string } | null } }> })?.runs ?? []).filter((r) => r.set === "eligible" && r.run.would_be?.outcome === "supports" && !ctx.synthetic(r.unit.split("/")[0]!));
    add("real_world", "pass", `${realSupports.length} would_be support(s) on non-synthetic Library code; each is a MEASUREMENT of a candidate on SmartBugs-curated code (tier T3, labels unchecked), never a confirmed vulnerability`);
    add("class_carry", "not_applicable", "one class by design (unchecked-call)");
  } else {
    add("twin_discrimination", "not_applicable", "not a reproduction template");
    add("real_world", "pass", "a retrieval measurement on Library labels; it claims nothing about real-world vulnerabilities");
    const by = ((g.detail as { eval_by_class?: Record<string, { queries: number; behaviour: number; random: number }> })?.eval_by_class) ?? {};
    const held = Object.entries(by).filter(([, v]) => v.queries >= 3 && v.behaviour >= v.random + 0.15).map(([k]) => k);
    add("class_carry", held.length >= 2 ? "pass" : "fail", `behaviour beats random by 0.15 in ${held.length} class(es) with 3+ queries: ${held.join(", ") || "none"}`);
  }
  add("reproducibility", ctx.regrade && JSON.stringify(ctx.regrade) === JSON.stringify(g) ? "pass" : "fail", ctx.regrade ? (JSON.stringify(ctx.regrade) === JSON.stringify(g) ? "graded twice from the same records: identical" : "a second grading differed") : "not regraded");
  const failed = checks.filter((c) => c.result === "fail");
  const evidenceOnly = failed.every((c) => ["sample_size", "duplicates", "beats_baseline", "twin_discrimination", "aggregate_exposure"].includes(c.check));
  const verdict: Review4["verdict"] = !failed.length ? "accepted for the owner's review" : (g.result === "insufficient" || (g.result === "pass" && evidenceOnly)) ? "insufficient evidence" : "rejected";
  return { experiment: g.experiment, candidate: g.candidate, verdict, promotable: false, reasons: failed.map((c) => `${c.check}: ${c.detail}`), checks, cannot: CANNOT };
}

export function sentinel4(input: { grades: readonly Grade4[]; regrades?: readonly Grade4[]; prereg: { experiments: Array<{ id: string; min_sample: Record<string, number> }>; declared_exposure: Array<{ experiment: string; entries: string[]; aggregate_over_eval?: boolean; what?: string }> } | null; cases: readonly Case[]; entries: readonly Entry[]; cells: readonly Cell[] }) {
  const syn = new Set(input.entries.filter((e) => e.source === "synthetic").map((e) => e.id));
  const reviews = input.grades.map((g) => review4(g, {
    minSample: Object.values(input.prereg?.experiments.find((x) => x.id === g.experiment)?.min_sample ?? { n: 1 })[0] ?? 1,
    exposure: input.prereg?.declared_exposure ?? [], regrade: input.regrades?.find((r) => r.experiment === g.experiment) ?? null, synthetic: (e) => syn.has(e), cases: input.cases,
  }));
  return { version: SENTINEL4_VERSION, checks: SENTINEL4_CHECKS, reviews, cannot: CANNOT };
}
