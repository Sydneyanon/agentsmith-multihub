import { describe, expect, it } from "vitest";
import { beats, fromMatrix, MIN_CASES, standing, TSK_ONLY, type EngineResult } from "./engine-standing.js";

const e = (engine: string, status: EngineResult["status"], hits: number, misses: number, false_alarms = 0, fixed_analysed = 20): EngineResult => ({ engine, status, hits, misses, false_alarms, fixed_analysed });
const by = (s: ReturnType<typeof standing>, g: string) => s.engines.find((x) => x.engine === g)!;

describe("engine standing (recommendation only)", () => {
  it("demotes an active engine whose recall upper bound is below another's lower bound (APEX beaten)", () => {
    const s = standing({ cases: "t", engines: [e("apex", "active", 2, 38), e("slither", "active", 30, 10)] });
    expect(by(s, "apex")).toMatchObject({ standing: "candidate-for-demotion", beaten_by: ["slither"] });
    expect(by(s, "slither")).toMatchObject({ standing: "keep", beats: ["apex"] });
    expect(s.decision).toBe(TSK_ONLY);
  });
  it("overlapping intervals keep both, even with different point estimates", () => {
    const s = standing({ cases: "t", engines: [e("a", "active", 10, 30), e("b", "candidate", 16, 24)] });
    expect(s.engines.map((x) => x.standing)).toEqual(["keep", "keep"]);
  });
  it("promotes a candidate only when it beats an active engine and is not worse on false alarms", () => {
    expect(by(standing({ cases: "t", engines: [e("old", "active", 5, 35), e("new", "candidate", 32, 8)] }), "new")).toMatchObject({ standing: "candidate-for-promotion", beats: ["old"] });
    const noisy = standing({ cases: "t", engines: [e("old", "active", 5, 35, 0), e("new", "candidate", 32, 8, 18)] });
    expect(by(noisy, "new").standing).toBe("keep"); expect(by(noisy, "old").standing).toBe("keep");
  });
  it("a candidate beating only another candidate is not promoted; a beaten candidate is never 'demoted'", () => {
    const s = standing({ cases: "t", engines: [e("c1", "candidate", 2, 38), e("c2", "candidate", 35, 5)] });
    expect(s.engines.map((x) => x.standing)).toEqual(["keep", "keep"]);
  });
  it("too few cases keeps everything as insufficient", () => {
    const s = standing({ cases: "t", engines: [e("a", "active", 0, MIN_CASES - 1, 0, 0), e("b", "candidate", MIN_CASES - 1, 0, 0, 0)] });
    expect(s.engines.every((x) => x.standing === "keep" && x.reason.startsWith("insufficient"))).toBe(true);
  });
  it("no fixed cases: the false-alarm guard is not measurable and says so", () => {
    const s = standing({ cases: "t", engines: [e("a", "active", 1, 39, 0, 0), e("b", "active", 35, 5, 0, 0)] });
    expect(s.guard).toMatch(/not measurable/); expect(by(s, "a").standing).toBe("candidate-for-demotion");
  });
  it("refuses engines graded on different cases, duplicates and impossible counts", () => {
    expect(() => standing({ cases: "t", engines: [e("a", "active", 1, 9), e("b", "active", 1, 10)] })).toThrow(/same cases/);
    expect(() => standing({ cases: "t", engines: [e("a", "active", 1, 9), e("a", "active", 1, 9)] })).toThrow(/duplicate/);
    expect(() => standing({ cases: "t", engines: [e("a", "active", 1, 9, 30, 20)] })).toThrow(/more false alarms/);
    expect(() => standing({ cases: "t", engines: [e("a", "active", -1, 9)] })).toThrow(/non-negative/);
  });
  it("beats() is strict at the boundary", () => {
    const b = (lower: number, upper: number) => ({ recall: { k: 1, n: 2, lower, upper }, false_alarms: null });
    expect(beats(b(0.5, 0.9), b(0.1, 0.5))).toBe(false); expect(beats(b(0.51, 0.9), b(0.1, 0.5))).toBe(true);
  });
  it("from a matrix, uses only cases every listed engine analysed", () => {
    const row = (entry: string, v: Record<string, string>, f?: Record<string, string>) => ({ entry, vulnerable: Object.fromEntries(Object.entries(v).map(([k, r]) => [k, { result: r }])),
      fixed: Object.fromEntries(Object.entries(f ?? {}).map(([k, r]) => [k, { result: r }])), has_fixed: !!f });
    const x = fromMatrix([row("a", { s: "detected", x: "missed" }, { s: "false_positive", x: "rejected_fixed" }), row("b", { s: "missed", x: "flagged_unclassified" }), row("c", { s: "detected", x: "not_analysed" })], ["s", "x"], ["s"]);
    expect(x.engines).toEqual([{ engine: "s", status: "active", hits: 1, misses: 1, false_alarms: 1, fixed_analysed: 1 }, { engine: "x", status: "candidate", hits: 1, misses: 1, false_alarms: 0, fixed_analysed: 1 }]);
  });
});
