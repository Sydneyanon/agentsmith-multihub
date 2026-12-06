import { describe, expect, it } from "vitest";
import { countsOf, holm, hypergeomCdf, mcnemarExact, partVerdict, simulateNull } from "./score.js";
import { roleOf, sealedHashes } from "./universe.js";

const noSim = { le: () => 0, mean: 0 };
const base = { catches_incumbent: 10, catches_candidate: 10, lost: 0, fa_incumbent: 40, fa_candidate: 20, fa_added: 0, removed_scored: 20, pool: 50, pool_positives: 10 };

describe("re-precision scorer", () => {
  it("McNemar and Holm match the engine-standing definitions", () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    expect(mcnemarExact(6, 0)).toBeCloseTo(2 / 64, 12);
    expect(holm([0.01, 0.04])).toEqual([0.02, 0.04]);
    expect(holm([0.04, 0.01])).toEqual([0.04, 0.02]);
  });
  it("hypergeometric null: P(no catch lost) when removing n of N flags, K of them catches", () => {
    expect(hypergeomCdf(0, 10, 2, 3)).toBeCloseTo((8 * 7 * 6) / (10 * 9 * 8), 12);
    expect(hypergeomCdf(2, 10, 2, 3)).toBeCloseTo(1, 12);
    const sim = simulateNull(10, 2, 3, 20000, 7);
    expect(sim.le(0)).toBeCloseTo(hypergeomCdf(0, 10, 2, 3), 1);
  });
  it("pass rule: all four conditions", () => {
    const pExact = hypergeomCdf(0, 50, 10, 20);
    expect(pExact).toBeLessThan(0.05);
    expect(partVerdict(base, 0.001, noSim).pass).toBe(true);
    expect(partVerdict({ ...base, lost: 1, catches_candidate: 9 }, 0.001, noSim).pass).toBe(false); // a lost catch
    expect(partVerdict({ ...base, fa_candidate: 33, removed_scored: 7 }, 0.001, noSim).reduction).toMatchObject({ removed: 7, required: 10, met: false }); // < 25%
    expect(partVerdict({ ...base, fa_incumbent: 8, fa_candidate: 4, removed_scored: 4 }, 0.001, noSim).reduction).toMatchObject({ required: 5, met: false }); // < 5 removed
    expect(partVerdict(base, 0.06, noSim).pass).toBe(false); // not significant after Holm
    expect(partVerdict({ ...base, pool_positives: 0, catches_incumbent: 0, catches_candidate: 0 }, 0.001, noSim).random_null.met).toBe(false); // nothing to lose: not distinguishable from random
  });
  it("counts: unscored files never enter the metric; a lost catch is counted", () => {
    const rows = [{ sha256: "a", role: "positive" }, { sha256: "b", role: "negative-library" }, { sha256: "c", role: "negative-fixed-twin" }, { sha256: "d", role: "unscored" }] as any[];
    const f = (incumbent: boolean, candidate: boolean) => ({ analysed: true, incumbent, candidate, kept: [], dropped: [] });
    const c = countsOf(rows, new Map([["a", f(true, false)], ["b", f(true, false)], ["c", f(true, true)], ["d", f(true, false)]]));
    expect(c).toMatchObject({ catches_incumbent: 1, catches_candidate: 0, lost: 1, fa_incumbent: 2, fa_candidate: 1, removed_scored: 2, pool: 3, pool_positives: 1 });
  });
  it("universe: roles and the sealed hash reading", () => {
    expect(roleOf(["reentrancy"], false)).toBe("positive");
    expect(roleOf(["reentrancy", "access-control"], false)).toBe("unscored");
    expect(roleOf(["unclassified"], false)).toBe("unscored");
    expect(roleOf(["arithmetic", "unclassified"], false)).toBe("negative-library");
    expect(roleOf(["reentrancy"], true)).toBe("negative-fixed-twin");
    expect([...sealedHashes([{ pairs: [{ vulnerable_sha256: "x", fixed_sha256: "y", label_sha256: "z", note: "n" }] }])].sort()).toEqual(["x", "y", "z"]);
  });
});
