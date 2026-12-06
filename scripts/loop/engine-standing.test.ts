import { describe, expect, it } from "vitest";
import { fromMatrix, guardOf, holm, mcnemarExact, MIN_CASES, MIN_FIXED, standing, TSK_ONLY, type EngineCases, type Role } from "./engine-standing.js";

/** per-case outcomes from pattern strings: H hit, M miss, N not analysed; A alarm, C clean, N not analysed */
const e = (engine: string, status: EngineCases["status"], vul: string, fixed = "C".repeat(20), role: Role = "class-less"): EngineCases => ({
  engine, status, role,
  vulnerable: Object.fromEntries([...vul].map((ch, i) => [`v${i}`, ch === "H" ? "hit" : ch === "M" ? "miss" : "not_analysed"])),
  fixed: Object.fromEntries([...fixed].map((ch, i) => [`f${i}`, ch === "A" ? "alarm" : ch === "C" ? "clean" : "not_analysed"])),
});
const H = (n: number) => "H".repeat(n), M = (n: number) => "M".repeat(n);
const S = (engines: EngineCases[]) => standing({ cases: "t", hit_definition: "any-signal", engines });
const by = (s: ReturnType<typeof standing>, g: string) => s.engines.find((x) => x.engine === g)!;

describe("engine standing (recommendation only): exact McNemar, Holm, non-inferiority guard", () => {
  it("exact McNemar and Holm", () => {
    expect(mcnemarExact(0, 0)).toBe(1); expect(mcnemarExact(0, 6)).toBeCloseTo(0.03125, 10); expect(mcnemarExact(6, 0)).toBeCloseTo(0.03125, 10);
    expect(mcnemarExact(3, 3)).toBe(1);
    const h = holm([0.01, 0.04, 0.03]); expect(h[0]).toBeCloseTo(0.03); expect(h[1]).toBeCloseTo(0.06); expect(h[2]).toBeCloseTo(0.06);
  });
  it("demotes an active engine beaten on paired cases (APEX beaten), and says the decision is TSK's", () => {
    const s = S([e("apex", "active", H(2) + M(38)), e("weirdness", "active", H(30) + M(10))]);
    expect(by(s, "apex")).toMatchObject({ standing: "candidate-for-demotion", beaten_by: ["weirdness"] });
    expect(by(s, "weirdness")).toMatchObject({ standing: "keep", beats: ["apex"] });
    expect(s.decision).toBe(TSK_ONLY); expect(s.hit_definition).toBe("any-signal"); expect(s.hit_definition_text).toMatch(/NOT class-correct/);
    expect(s.pairs[0]).toMatchObject({ only_a: 0, only_b: 28, significant: true, winner: "weirdness" });
  });
  it("the test is on DISCORDANT pairs: the same marginals separate or not depending on the pairing", () => {
    // 10 vs 16 hits of 40: B's hits a superset of A's -> 6 discordant, all B: p = 1/32 (significant, though the CP intervals overlap)
    const nested = S([e("a", "active", H(10) + M(30)), e("b", "candidate", H(16) + M(24))]);
    expect(nested.pairs[0]).toMatchObject({ only_a: 0, only_b: 6, significant: true, winner: "b" });
    expect(by(nested, "b").standing).toBe("candidate-for-promotion");
    // same marginals, disjoint hits -> 10 vs 16 discordant: not significant
    const disjoint = S([e("a", "active", H(10) + M(30)), e("b", "candidate", M(10) + H(16) + M(14))]);
    expect(disjoint.pairs[0]).toMatchObject({ only_a: 10, only_b: 16, significant: false });
    expect(disjoint.engines.map((x) => x.standing)).toEqual(["keep", "keep"]);
  });
  it("Holm across pairs: a pair significant alone can fail after correction", () => {
    const solo = S([e("a", "active", H(10) + M(30)), e("b", "active", H(16) + M(24))]);
    expect(solo.pairs[0]!.significant).toBe(true);
    const three = S([e("a", "active", H(10) + M(30)), e("b", "active", H(16) + M(24)), e("c", "active", H(10) + M(30))]);
    expect(three.pairs.every((p) => p.p_holm >= p.p)).toBe(true);
    expect(three.pairs.find((p) => p.a === "a" && p.b === "b")!.significant).toBe(false); // 1/32 * 3 > 0.05
  });
  it("promotion needs a MEASURED, met false-alarm guard (non-inferiority, at least MIN_FIXED paired fixed cases)", () => {
    expect(MIN_FIXED).toBe(10);
    const ok = S([e("old", "active", H(5) + M(35)), e("new", "candidate", H(32) + M(8))]);
    expect(by(ok, "new")).toMatchObject({ standing: "candidate-for-promotion", beats: ["old"] });
    // 9 fixed cases: not measurable -> keep, never promoted
    const few = S([e("old", "active", H(5) + M(35), "C".repeat(9)), e("new", "candidate", H(32) + M(8), "C".repeat(9))]);
    expect(by(few, "new").standing).toBe("keep"); expect(by(few, "new").reason).toMatch(/not_measurable \(9 paired fixed cases, at least 10 needed\)/);
    expect(few.guard).toMatch(/NOT MEASURABLE/);
    // no fixed case at all: not measurable -> keep
    expect(by(S([e("old", "active", H(5) + M(35), ""), e("new", "candidate", H(32) + M(8), "")]), "new").standing).toBe("keep");
    // fixed cases the other engine did not analyse do not count toward the guard
    const half = S([e("old", "active", H(5) + M(35), "C".repeat(10) + "N".repeat(10)), e("new", "candidate", H(32) + M(8), "C".repeat(20))]);
    expect(by(half, "new").standing).toBe("candidate-for-promotion");
    const halfNA = S([e("old", "active", H(5) + M(35), "C".repeat(9) + "N".repeat(11)), e("new", "candidate", H(32) + M(8), "C".repeat(20))]);
    expect(by(halfNA, "new").standing).toBe("keep");
  });
  it("a noisier winner fails the guard: no promotion, and the beaten active engine is kept", () => {
    const noisy = S([e("old", "active", H(5) + M(35), "C".repeat(20)), e("new", "candidate", H(32) + M(8), "A".repeat(18) + "CC")]);
    expect(by(noisy, "new").standing).toBe("keep"); expect(by(noisy, "new").reason).toMatch(/guard not_met/);
    expect(by(noisy, "old").standing).toBe("keep");
    expect(guardOf(e("new", "candidate", "", "A".repeat(18) + "CC"), e("old", "active", "", "C".repeat(20)))).toMatchObject({ result: "not_met", paired_fixed: 20, winner_only: 18 });
    // one extra alarm in 40 paired fixed cases stays inside the margin
    expect(guardOf(e("w", "active", "", "A" + "C".repeat(39)), e("l", "active", "", "C".repeat(40)))).toMatchObject({ result: "met" });
  });
  it("demotion with an unmeasurable guard is still recommended, and says the guard was not measurable", () => {
    const s = S([e("a", "active", H(1) + M(39), ""), e("b", "active", H(35) + M(5), "")]);
    expect(by(s, "a").standing).toBe("candidate-for-demotion"); expect(by(s, "a").reason).toMatch(/NOT MEASURABLE/);
  });
  it("a case an engine did not analyse counts as a MISS, and coverage is reported", () => {
    const s = S([e("a", "active", H(5) + "N".repeat(35)), e("b", "active", H(5) + M(35))]);
    expect(by(s, "a")).toMatchObject({ recall: { k: 5, n: 40 }, coverage: { analysed: 5, n: 40 } });
    expect(by(s, "b")).toMatchObject({ recall: { k: 5, n: 40 }, coverage: { analysed: 40, n: 40 } });
    expect(s.pairs[0]).toMatchObject({ only_a: 0, only_b: 0, significant: false });
  });
  it("a candidate beating only another candidate is not promoted; a beaten candidate is never 'demoted'", () => {
    const s = S([e("c1", "candidate", H(2) + M(38)), e("c2", "candidate", H(35) + M(5))]);
    expect(s.engines.map((x) => x.standing)).toEqual(["keep", "keep"]);
  });
  it("too few cases keeps everything as insufficient", () => {
    const s = S([e("a", "active", M(MIN_CASES - 1)), e("b", "candidate", H(MIN_CASES - 1))]);
    expect(s.engines.every((x) => x.standing === "keep" && x.reason.startsWith("insufficient"))).toBe(true);
  });
  it("refuses mixed roles, class-line hits on class-less engines, different cases, duplicates and bad outcomes", () => {
    expect(() => S([e("a", "active", H(5), undefined, "class-naming"), e("b", "active", H(5), undefined, "class-less")])).toThrow(/mixed-role/);
    expect(() => standing({ cases: "t", hit_definition: "class-line-strict", engines: [e("a", "active", H(5))] })).toThrow(/class-naming engines only/);
    expect(() => S([e("a", "active", H(5)), e("b", "active", H(6))])).toThrow(/same cases/);
    expect(() => S([e("a", "active", H(5), "C"), e("b", "active", H(5), "CC")])).toThrow(/same cases/);
    expect(() => S([e("a", "active", H(5)), e("a", "active", H(5))])).toThrow(/duplicate/);
    expect(() => S([{ ...e("a", "active", H(1)), vulnerable: { v0: "yes" as never } }])).toThrow(/vulnerable v0/);
    expect(() => standing({ cases: "t", hit_definition: "nope" as never, engines: [] })).toThrow(/hit definition/);
  });
});

describe("engine standing from a calibration matrix", () => {
  const row = (entry: string, v: Record<string, string>, f?: Record<string, string>, location?: Record<string, { hit_line_strict: boolean; class_match: "strict" | "broadened" | null } | null>) => ({
    entry, vulnerable: Object.fromEntries(Object.entries(v).map(([k, r]) => [k, { result: r }])),
    fixed: Object.fromEntries(Object.entries(f ?? {}).map(([k, r]) => [k, { result: r }])), has_fixed: !!f, location: location ?? null });
  it("keeps every case (not analysed = miss) with any-signal hits, and assigns roles", () => {
    const x = fromMatrix([row("a", { weirdness: "flagged_unclassified", apex: "missed" }, { weirdness: "false_positive", apex: "rejected_fixed" }),
      row("b", { weirdness: "missed", apex: "flagged_unclassified" }), row("c", { weirdness: "flagged_unclassified", apex: "not_analysed" })], ["weirdness", "apex"], ["weirdness"]);
    expect(x.hit_definition).toBe("any-signal");
    expect(x.engines).toEqual([
      { engine: "weirdness", status: "active", role: "class-less", vulnerable: { a: "hit", b: "miss", c: "hit" }, fixed: { a: "alarm" } },
      { engine: "apex", status: "candidate", role: "class-less", vulnerable: { a: "miss", b: "hit", c: "not_analysed" }, fixed: { a: "clean" } }]);
  });
  it("class-line-strict: only labelled entries; hit needs hit_line_strict AND class_match strict; class-less engines refused", () => {
    const L = (s: boolean, c: "strict" | "broadened" | null) => ({ hit_line_strict: s, class_match: c });
    const rows = [row("a", { structural: "detected", slither: "detected" }, undefined, { structural: L(true, "strict"), slither: L(true, "broadened") }),
      row("b", { structural: "detected", slither: "missed" }, undefined, { structural: L(false, "strict"), slither: null }),
      row("c", { structural: "detected", slither: "not_analysed" }, undefined, { structural: L(true, "strict"), slither: null }),
      row("u", { structural: "detected", slither: "detected" })]; // no line label: not a case
    const x = fromMatrix(rows, ["structural", "slither"], ["structural", "slither"], "class-line-strict");
    expect(x.engines.map((g) => g.vulnerable)).toEqual([{ a: "hit", b: "miss", c: "hit" }, { a: "miss", b: "miss", c: "not_analysed" }]);
    expect(x.cases).toMatch(/class-correct line-level/);
    expect(standing(x).hit_definition).toBe("class-line-strict");
    expect(() => standing(fromMatrix(rows, ["weirdness"], [], "class-line-strict"))).toThrow(/class-naming engines only/);
    expect(() => fromMatrix(rows, ["foundry"], [])).toThrow(/no role/);
  });
});
