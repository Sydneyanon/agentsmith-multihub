import { describe, expect, it } from "vitest";
import { COMPONENTS, METRICS } from "./catalogue.js";
import { comparisons, componentViews, evaluateMeasurement, questions } from "./evaluate.js";
import type { Measurement, Registry } from "./extract.js";
import { REGISTRY } from "./registry.generated.js";

const metric = (id: string) => METRICS.find((m) => m.id === id)!;
const m = (over: Partial<Measurement>): Measurement => ({ id: "x", component: "structural", metric: "recall.strict", set: { id: "s", description: "d", kind: "real_protocol" }, numerator: 50, denominator: 60, clusters: 12,
  exposure: "blind", exposure_evidence: "fixture", basis: "verified", engine_version: "v1", recorded_on: "2026-12-01", source: { path: "p", sha256: "0".repeat(64), pointer: "pointer" }, note: null, k10_exercise_met: null, ...over });
const det = { deterministic: true };

describe("labels and bands follow sentinel-plan §6 exactly", () => {
  it("a sufficient verified measurement is PROVEN, but recall has no approved threshold, so no band is invented", () => {
    const e = evaluateMeasurement(m({}), metric("recall.strict"), det);
    expect(e.label).toBe("PROVEN"); expect(e.band).toBe("no_threshold"); expect(e.progress).toBeNull();
    expect(e.value).toBeCloseTo(50 / 60, 12);
  });

  it("an insufficient measurement gives no verdict and says why", () => {
    const e = evaluateMeasurement(m({ denominator: 15, numerator: 2, clusters: null }), metric("recall.strict"), det);
    expect(e.label).toBe("INSUFFICIENT"); expect(e.band).toBe("no_verdict");
    expect(e.band_reason).toContain("n = 15 < 30"); expect(e.band_reason).toContain("codebase clusters not recorded");
  });

  it("unadjudicated or worker-reported evidence is at best an ESTIMATE", () => {
    expect(evaluateMeasurement(m({ basis: "unadjudicated" }), metric("recall.strict"), det).label).toBe("ESTIMATE");
    expect(evaluateMeasurement(m({ basis: "worker_reported" }), metric("recall.strict"), det).label).toBe("ESTIMATE");
  });

  it("fpr_ctrl: one alarm fails the zero-tolerance gate without any sample size (R1); zero alarms need the K10 minimum for a verdict", () => {
    const fail = evaluateMeasurement(m({ metric: "fpr_ctrl", numerator: 1, denominator: 41, clusters: null, exposure: "seen" }), metric("fpr_ctrl"), det);
    expect(fail.band).toBe("poor"); expect(fail.progress).toBe(0); expect(fail.band_reason).toMatch(/Gate failed: 1 alarm/);
    const quiet = evaluateMeasurement(m({ metric: "fpr_ctrl", numerator: 0, denominator: 41 }), metric("fpr_ctrl"), det);
    expect(quiet.band).toBe("no_verdict"); expect(quiet.band_reason).toContain("K10 exercise minimum not recorded");
    const met = evaluateMeasurement(m({ metric: "fpr_ctrl", numerator: 0, denominator: 41, k10_exercise_met: true }), metric("fpr_ctrl"), det);
    expect(met.band).toBe("excellent"); expect(met.progress).toBe(100);
  });

  it("reproducibility: the 'must be 1' gate applies to deterministic engines only; progress is the fraction of identical pairs", () => {
    const bad = evaluateMeasurement(m({ metric: "reproducibility", numerator: 3, denominator: 4 }), metric("reproducibility"), det);
    expect(bad.band).toBe("poor"); expect(bad.progress).toBe(75);
    const seeded = evaluateMeasurement(m({ metric: "reproducibility", numerator: 3, denominator: 4 }), metric("reproducibility"), { deterministic: false });
    expect(seeded.band).not.toBe("poor");
  });
});

describe("views over the committed registry", () => {
  const views = componentViews(REGISTRY);

  it("lists every component, and every metric for each, as measured, not measured or not applicable (never a 0 for missing data)", () => {
    expect(views.map((v) => v.component.id)).toEqual(COMPONENTS.map((c) => c.id));
    for (const v of views) {
      expect(v.metrics.map((r) => r.metric)).toEqual(METRICS.map((x) => x.id));
      for (const r of v.metrics) {
        if (r.status !== "measured") expect(r.measurements).toEqual([]);
        if (!r.applicable) expect(r.status).toBe("not_applicable");
      }
    }
    const grok = views.find((v) => v.component.id === "grok")!;
    expect(grok.measured).toBe(0); expect(grok.component.integration).toBe("not_an_engine");
    expect(views.find((v) => v.component.id === "apex")!.metrics.find((r) => r.metric === "recall.strict")!.status).toBe("not_applicable");
  });

  it("no measurement in today's records is sufficient, so no performance verdict is shown", () => {
    const all = views.flatMap((v) => v.metrics.flatMap((r) => r.measurements));
    expect(all.filter((e) => e.label !== "INSUFFICIENT")).toEqual([]);
    for (const e of all.filter((x) => x.band !== "poor")) expect(e.band).toBe("no_verdict");
  });

  it("none of the five questions is answerable yet, and each says what it needs", () => {
    const qs = questions(views);
    expect(qs.map((q) => q.id)).toEqual(["Q1", "Q2", "Q3", "Q4", "Q5"]);
    for (const q of qs) { expect(q.answerable).toBe(false); expect(q.reasons.length).toBeGreaterThan(0); expect(q.needs.length).toBeGreaterThan(10); }
    expect(qs[3]!.reasons.some((r) => r.includes("inconclusive"))).toBe(true);
  });

  it("compares engines only on the same metric and the same set", () => {
    for (const c of comparisons(views)) {
      expect(new Set(c.rows.map((r) => r.set.id))).toEqual(new Set([c.set]));
      expect(new Set(c.rows.map((r) => r.metric))).toEqual(new Set([c.metric]));
      expect(new Set(c.rows.map((r) => r.component)).size).toBeGreaterThanOrEqual(2);
    }
  });

  it("refuses a registry that names an unknown metric or a metric that does not apply", () => {
    const bad = (x: Partial<Measurement>): Registry => ({ version: "t", measurements: [m(x)], breakdowns: [] });
    expect(() => componentViews(bad({ metric: "volume" }))).toThrow(/unknown metric/);
    expect(() => componentViews(bad({ component: "apex", metric: "recall.strict" }))).toThrow(/does not apply/);
  });
});
