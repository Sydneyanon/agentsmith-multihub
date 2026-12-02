import { describe, expect, it } from "vitest";
import { binomCdf, clopperPearson, lowerBoundOneSided, suff1, upperBoundOneSided } from "./stats.js";

describe("sentinel-plan §6.2 statistics", () => {
  it("Clopper–Pearson matches published exact values", () => {
    const a = clopperPearson(0, 10); expect(a.lower).toBe(0); expect(a.upper).toBeCloseTo(0.308497, 5);
    const b = clopperPearson(5, 10); expect(b.lower).toBeCloseTo(0.187086, 5); expect(b.upper).toBeCloseTo(0.812914, 5);
    const c = clopperPearson(10, 10); expect(c.upper).toBe(1); expect(c.lower).toBeCloseTo(0.691503, 5);
  });

  it("is symmetric: the interval for k/n mirrors the interval for (n−k)/n", () => {
    for (const [k, n] of [[3, 17], [20, 38], [81, 101], [1, 2]] as const) {
      const x = clopperPearson(k, n), y = clopperPearson(n - k, n);
      expect(x.lower).toBeCloseTo(1 - y.upper, 9); expect(x.upper).toBeCloseTo(1 - y.lower, 9);
    }
  });

  it("each bound is exactly where the binomial tail equals α/2", () => {
    const { lower, upper } = clopperPearson(20, 38);
    expect(binomCdf(20, 38, upper)).toBeCloseTo(0.025, 6);
    expect(1 - binomCdf(19, 38, lower)).toBeCloseTo(0.025, 6);
  });

  it("zero events: the one-sided upper bound is exactly 1 − 0.05^(1/n)", () => {
    for (const n of [1, 8, 30, 60]) expect(upperBoundOneSided(0, n)).toBe(1 - Math.pow(0.05, 1 / n));
    expect(upperBoundOneSided(0, 10)).toBeCloseTo(0.258866, 6);
    expect(lowerBoundOneSided(0, 10)).toBe(0);
  });

  it("refuses impossible proportions instead of returning a number", () => {
    expect(() => clopperPearson(0, 0)).toThrow(RangeError);
    expect(() => clopperPearson(5, 4)).toThrow(RangeError);
    expect(() => clopperPearson(1.5, 4)).toThrow(RangeError);
  });

  it("SUFF-1 names every failing condition", () => {
    expect(suff1({ numerator: 20, denominator: 38, clusters: null, exposure: "blind" })).toEqual({ sufficient: false, missing: ["codebase clusters not recorded", "95% interval width 0.332 > 0.30"] });
    expect(suff1({ numerator: 2, denominator: 15, clusters: 1, exposure: "not_recorded" }).missing).toEqual(["n = 15 < 30", "1 codebase clusters < 5", "exposure is not recorded, not blind or blind-labels", "95% interval width 0.388 > 0.30"]);
    expect(suff1({ numerator: 50, denominator: 60, clusters: 12, exposure: "blind-labels" })).toEqual({ sufficient: true, missing: [] });
    expect(suff1({ numerator: 50, denominator: 60, clusters: 12, exposure: "tuned" }).missing).toEqual(["exposure is tuned, not blind or blind-labels"]);
  });

  it("SUFF-1 for a zero-tolerance gate is the K10 exercise minimum instead", () => {
    expect(suff1({ numerator: 0, denominator: 500, clusters: 50, exposure: "blind", zeroToleranceGate: true, k10ExerciseMet: null }).missing).toEqual(["K10 exercise minimum not recorded"]);
    expect(suff1({ numerator: 0, denominator: 3, clusters: null, exposure: "seen", zeroToleranceGate: true, k10ExerciseMet: true })).toEqual({ sufficient: true, missing: [] });
  });
});
