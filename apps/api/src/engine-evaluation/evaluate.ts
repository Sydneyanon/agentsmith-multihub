import { COMPONENTS, METRICS, metricAppliesTo, type ComponentDef, type MetricDef } from "./catalogue.js";
import type { Measurement, Registry } from "./extract.js";
import { clopperPearson, lowerBoundOneSided, suff1, upperBoundOneSided, type Sufficiency } from "./stats.js";

/**
 * Turns registry measurements into what the Engine Control Room shows, using only sentinel-plan §6:
 * - labels PROVEN / ESTIMATE / INSUFFICIENT / NOT MEASURABLE (§6.2);
 * - bands only where §6 defines a threshold (the zero-tolerance gates); everything else is "no approved threshold";
 * - no verdict without sufficiency (§6.2), except a gate failure, which needs no sample (§6.4 R1, R3);
 * - no overall score, and no value where nothing was measured.
 */

export type Label = "PROVEN" | "ESTIMATE" | "INSUFFICIENT" | "NOT MEASURABLE";
export type Band = "excellent" | "good" | "needs_improvement" | "poor" | "no_verdict" | "no_threshold" | "not_measured" | "not_applicable";

export interface Evaluated extends Measurement {
  value: number;
  interval95: { lower: number; upper: number };
  one_sided95: { lower: number; upper: number };
  sufficiency: Sufficiency;
  label: Label;
  band: Band;
  band_reason: string;
  /** 0–100 toward the defined excellent target, reversed for ↓ metrics; null where §6 defines no target or no verdict is allowed. */
  progress: number | null;
}

export function evaluateMeasurement(m: Measurement, metric: MetricDef, component: Pick<ComponentDef, "deterministic">): Evaluated {
  const value = m.numerator / m.denominator;
  const interval95 = clopperPearson(m.numerator, m.denominator);
  const one_sided95 = { lower: lowerBoundOneSided(m.numerator, m.denominator), upper: upperBoundOneSided(m.numerator, m.denominator) };
  const zeroGate = metric.gate === "zero";
  const sufficiency = suff1({ numerator: m.numerator, denominator: m.denominator, clusters: m.clusters, exposure: m.exposure, zeroToleranceGate: zeroGate, k10ExerciseMet: m.k10_exercise_met });
  const label: Label = !sufficiency.sufficient ? "INSUFFICIENT" : m.basis === "verified" ? "PROVEN" : "ESTIMATE";

  let band: Band; let band_reason: string; let progress: number | null = null;
  const gateApplies = metric.gate === "zero" || (metric.gate === "one_if_deterministic" && component.deterministic);
  if (!gateApplies) {
    band = label === "INSUFFICIENT" ? "no_verdict" : "no_threshold";
    band_reason = label === "INSUFFICIENT" ? `Not enough evidence: ${sufficiency.missing.join("; ")}` : "sentinel-plan §6 defines no threshold for this metric; none is invented";
  } else {
    const target = metric.gate === "zero" ? 0 : 1;
    const meets = m.numerator === target * m.denominator;
    if (!meets) {
      // a gate failure needs no sample (§6.4 R1 control alarm, R3 determinism)
      band = "poor";
      band_reason = metric.gate === "zero" ? `Gate failed: ${m.numerator} alarm(s); zero tolerance (${metric.gateSource})` : `Gate failed: ${m.denominator - m.numerator} of ${m.denominator} repeat pair(s) differ; a deterministic engine must be exactly 1 (${metric.gateSource})`;
      progress = metric.gate === "zero" ? 0 : Math.round(value * 100);
    } else if (label === "INSUFFICIENT") {
      band = "no_verdict";
      band_reason = `Meets the gate on this set, but not enough evidence for a verdict: ${sufficiency.missing.join("; ")}`;
    } else {
      band = "excellent";
      band_reason = `Meets the gate (${metric.gateSource})`;
      progress = 100;
    }
  }
  return { ...m, value, interval95, one_sided95, sufficiency, label, band, band_reason, progress };
}

/** `status` is about the row; per-set verdicts are on each measurement (one set never stands for the others). */
export interface MetricRow { metric: string; applicable: boolean; status: "not_applicable" | "not_measured" | "measured"; measurements: Evaluated[] }
export interface ComponentView { component: ComponentDef; metrics: MetricRow[]; measured: number }

export function componentViews(registry: Registry): ComponentView[] {
  const byId = new Map(METRICS.map((m) => [m.id, m]));
  for (const m of registry.measurements) {
    if (!byId.has(m.metric)) throw new Error(`registry: unknown metric ${m.metric}`);
    if (!COMPONENTS.some((c) => c.id === m.component)) throw new Error(`registry: unknown component ${m.component}`);
  }
  return COMPONENTS.map((c) => {
    const rows = METRICS.map((metric): MetricRow => {
      const applicable = metricAppliesTo(metric, c.kinds);
      const measurements = registry.measurements.filter((m) => m.component === c.id && m.metric === metric.id)
        .map((m) => evaluateMeasurement(m, metric, c))
        .sort((a, b) => b.recorded_on.localeCompare(a.recorded_on) || a.id.localeCompare(b.id));
      if (measurements.length > 0 && !applicable) throw new Error(`registry: ${metric.id} does not apply to ${c.id}`);
      return { metric: metric.id, applicable, status: !applicable ? "not_applicable" : measurements.length === 0 ? "not_measured" : "measured", measurements };
    });
    return { component: c, metrics: rows, measured: rows.reduce((n, r) => n + r.measurements.length, 0) };
  });
}

export interface Question { id: string; question: string; answerable: boolean; answer: string; reasons: string[]; needs: string }

/** The five evaluation questions, answered only from sufficient measurements; otherwise the exact reasons it cannot be answered. */
export function questions(views: ComponentView[]): Question[] {
  const all = views.flatMap((v) => v.metrics.flatMap((r) => r.measurements));
  const sufficient = (metric: string) => all.filter((m) => m.metric === metric && m.label !== "INSUFFICIENT");
  const realCode = (m: Evaluated) => m.set.kind === "real_protocol" || m.set.kind === "public_labelled";
  const needs = "a sealed real-code held-out set scored once per engine (heldout5: owner gates A22, A23; eval/heldout5/PREREGISTRATION-PROPOSED.md)";

  const recall = all.filter((m) => m.metric === "recall.strict");
  const recallOk = sufficient("recall.strict").filter(realCode);
  const sets = new Map<string, Set<string>>();
  for (const m of recallOk) sets.set(m.set.id, (sets.get(m.set.id) ?? new Set()).add(m.component));
  const shared = [...sets.entries()].filter(([, cs]) => cs.size >= 2);
  const q1: Question = { id: "Q1", question: "Which individual engine is currently best?", answerable: shared.length > 0,
    answer: shared.length > 0 ? "Comparable measurements exist; see the comparison table." : "No verdict: no real-code set has sufficient recall measurements for two or more engines.",
    reasons: [`${recall.length} recall measurement(s) recorded, ${recall.filter(realCode).length} on real code, ${recallOk.length} sufficient on real code (SUFF-1)`,
      ...[...new Set(recall.map((m) => m.component))].map((c) => `${c}: recall recorded only on ${[...new Set(recall.filter((m) => m.component === c).map((m) => m.set.id))].join(", ")}`)], needs };

  const contrib = all.filter((m) => m.metric === "independent_contribution");
  const q2: Question = { id: "Q2", question: "Which engine finds vulnerabilities the others miss?", answerable: contrib.some((m) => m.label !== "INSUFFICIENT"),
    answer: contrib.length ? "See independent contribution per engine." : "No verdict: no independent-contribution measurement is recorded.",
    reasons: [`${contrib.length} independent_contribution measurement(s); it needs verified items from at least two engines on the same set (AW-v1 §7.2)`], needs };

  const combined = all.filter((m) => m.component === "combined");
  const q3: Question = { id: "Q3", question: "Does the combined system beat the strongest individual engine?", answerable: false,
    answer: "No verdict: the combined system (arm C) has never been measured.",
    reasons: [`${combined.length} measurement(s) of arm C; I7 (arms and scorer) not started (docs/architecture/sentinel-i8-prerequisites.md)`], needs };

  const pairs: string[] = [];
  for (const c of new Set(all.map((m) => m.component))) for (const metric of ["recall.strict"]) {
    const bySet = new Map<string, Evaluated[]>();
    for (const m of all.filter((x) => x.component === c && x.metric === metric)) bySet.set(m.set.id, [...(bySet.get(m.set.id) ?? []), m]);
    for (const [set, ms] of bySet) {
      const versions = [...new Set(ms.map((m) => m.engine_version))];
      if (versions.length >= 2) pairs.push(`${c} on ${set}: ${versions.join(" vs ")}: ${ms.every((m) => m.label !== "INSUFFICIENT") ? "eligible for the §6.3 paired test" : "inconclusive (SUFF-1 fails; §6.3 'small samples')"}`);
    }
  }
  const q4: Question = { id: "Q4", question: "Which recalibrations measurably improve performance?", answerable: false,
    answer: pairs.length ? "None demonstrated: every recorded version comparison is inconclusive." : "No verdict: no version comparison is recorded.",
    reasons: pairs.length ? pairs : ["no two versions of one engine were scored on the same set"], needs: "a candidate registered before scoring, compared with the frozen version under sentinel-plan §6.3 on a sealed set" };

  const unseen = [...new Set(recall.filter((m) => realCode(m) && (m.exposure === "blind" || m.exposure === "blind-labels")).map((m) => m.set.id))];
  const q5: Question = { id: "Q5", question: "Does the system improve on unseen code over successive versions?", answerable: false,
    answer: "No verdict: a trend needs at least two sealed real-code sets, each scored once.",
    reasons: [`${unseen.length} sealed real-code set(s) with blind recall recorded`, "the synthetic corpora are spent or tuned and measure single-function shapes, not real code"], needs };

  return [q1, q2, q3, q4, q5];
}

/** Same metric, same set, different engines: the only comparisons the page shows side by side. */
export function comparisons(views: ComponentView[]): Array<{ metric: string; set: string; set_description: string; rows: Evaluated[] }> {
  const all = views.flatMap((v) => v.metrics.flatMap((r) => r.measurements));
  const groups = new Map<string, Evaluated[]>();
  for (const m of all) groups.set(`${m.metric}\u0000${m.set.id}`, [...(groups.get(`${m.metric}\u0000${m.set.id}`) ?? []), m]);
  return [...groups.values()].filter((ms) => new Set(ms.map((m) => m.component)).size >= 2)
    .map((ms) => ({ metric: ms[0]!.metric, set: ms[0]!.set.id, set_description: ms[0]!.set.description, rows: ms.sort((a, b) => a.component.localeCompare(b.component) || a.engine_version.localeCompare(b.engine_version)) }))
    .sort((a, b) => a.metric.localeCompare(b.metric) || a.set.localeCompare(b.set));
}
