import { describe, expect, it } from "vitest";
import { armCounts, armVerdict, atLocation, itemOf } from "./score-v2.js";
import { explanationLocation, pocCalls, recoveredLocation } from "./universe-v2.js";

describe("re-precision/2 location and scoring", () => {
  const loc = { functions: ["withdraw"], lines: [54], ranges: [[100, 120]] as Array<[number, number]>, source: "t" };
  it("location: function name, ±5 lines of a point, or inside a widened range", () => {
    expect(atLocation(loc, { functions: ["withdraw"], lines: [] })).toBe(true);
    expect(atLocation(loc, { functions: ["x"], lines: [59] })).toBe(true);
    expect(atLocation(loc, { functions: ["x"], lines: [60] })).toBe(false);
    expect(atLocation(loc, { functions: ["x"], lines: [95] })).toBe(true);
    expect(atLocation(loc, { functions: ["x"], lines: [126] })).toBe(false);
  });
  it("items: Structural callLine; Slither function elements and external call lines", () => {
    expect(itemOf("structural", { function: "f", detail: { callLine: 7 } })).toEqual({ functions: ["f"], lines: [7] });
    expect(itemOf("slither", { elements: [{ type: "function", name: "g", lines: [1, 9] }, { type: "node", name: "c", role: "external_calls", lines: [4, 4] }, { type: "node", name: "w", role: "variables_written", lines: [5, 5] }] })).toEqual({ functions: ["g"], lines: [4] });
  });
  it("PoC and explanation locations", () => {
    expect([...pocCalls("pool.deposit{value: 1}(x); // a.ignored(\n IERC20(t).approve(p, 1); token.sell(2);")].sort()).toEqual(["approve", "deposit", "sell"]);
    expect(recoveredLocation(new Set(["deposit", "approve", "sell", "other"]), "pool.deposit(1); t.approve(a,1); j.sell(1);")).toEqual(["deposit", "sell"]);
    expect(explanationLocation(new Set(["withdraw", "transfer", "deposit"]), "call withdraw again, then transfer <!-- deposit -->")).toEqual(["transfer", "withdraw"]);
  });
  it("counts and outcome: a lost location catch fails; insufficient fresh positives caps a clean arm", () => {
    const rows = [{ sha256: "p", role: "positive", location: loc }, { sha256: "u", role: "positive", location: null }, { sha256: "n", role: "negative-library", location: null }, { sha256: "m", role: "negative-fixed-twin", location: null }] as any[];
    const f = (flagInc: boolean, flagCand: boolean, catchInc = false, catchCand = false) => ({ analysed: true, flagInc, flagCand, catchInc, catchCand, dropped: [] });
    const c = armCounts(rows, new Map([["p", f(true, true, true, false)], ["u", f(true, false)], ["n", f(true, false)], ["m", f(true, true)]]));
    expect(c).toMatchObject({ positives_located: 1, positives_unknown: 1, catches_inc: 1, catches_cand: 0, lost: 1, offloc_cand: 1, fa_inc: 2, fa_cand: 1, pool: 3, pool_catches: 1, worsened: 2 });
    expect(armVerdict(c, 0.001, true).outcome).toBe("FAIL");
    const clean = { ...c, lost: 0, catches_cand: 1, offloc_cand: 0, fa_inc: 40, fa_cand: 10, worsened: 30, pool: 41, pool_catches: 1 };
    expect(armVerdict(clean, 0.001, true).conds.G_zero_lost_location_catches).toBe(true);
  });
});
