import { describe, expect, it } from "vitest";
import { baselineDecision, decideSlither, gradeSelection, learn, pragmaFamily, type SlitherExperience } from "./selection-learning.js";
import { decideLX0002, partB, run5Truth } from "../../../../../eval/loop/grade-selection.js";

const src = (p: string) => `pragma solidity ${p};\ncontract C {}`;

describe("brain-select/slither-compile/c1 (candidate; the Brain's active selection is unchanged)", () => {
  it("reads the pragma family from the source text", () => {
    expect(pragmaFamily(src("^0.5.2"))).toBe("0.5");
    expect(pragmaFamily(src(">=0.4.22 <0.6.0"))).toBe("0.4");
    expect(pragmaFamily(src("0.8.19"))).toBe("0.8");
    expect(pragmaFamily("contract C {}")).toBe("none");
  });
  it("abstains only with enough failed experience, and cites it", () => {
    const exp: SlitherExperience[] = [1, 2, 3].map((i) => ({ id: `x${i}`, family: "0.5", outcome: "compile_failed" }));
    const d = decideSlither(learn(exp), src("^0.5.0"));
    expect(d).toMatchObject({ decision: "abstain", family: "0.5" }); expect(d.evidence).toEqual(["x1", "x2", "x3"]);
    expect(decideSlither(learn(exp.slice(0, 2)), src("^0.5.0")).decision).toBe("select"); // two records are not enough
    expect(decideSlither(learn(exp), src("^0.4.24")).decision).toBe("select"); // an unknown family is explored
  });
  it("keeps running a family that mostly works", () => {
    const exp: SlitherExperience[] = Array.from({ length: 10 }, (_x, i) => ({ id: `y${i}`, family: "0.4", outcome: i < 8 ? "compile_failed" : "ran" }));
    expect(decideSlither(learn(exp), src("^0.4.24")).decision).toBe("select"); // 80% < 90%
  });
  it("the baseline always selects", () => expect(baselineDecision(src("^0.5.0")).decision).toBe("select"));
  it("grades: insufficient under 30 failures; loses at most 2% of good runs", () => {
    const ab = decideSlither(learn([1, 2, 3].map((i) => ({ id: `z${i}`, family: "0.5", outcome: "compile_failed" as const }))), src("^0.5.0"));
    const sel = baselineDecision(src("^0.4.0"));
    expect(gradeSelection(Array.from({ length: 10 }, (_x, i) => ({ id: `${i}`, truth: "compile_failed" as const, candidate: ab }))).verdict).toBe("insufficient");
    const rows = [...Array.from({ length: 40 }, (_x, i) => ({ id: `f${i}`, truth: "compile_failed" as const, candidate: ab })), ...Array.from({ length: 100 }, (_x, i) => ({ id: `r${i}`, truth: "ran" as const, candidate: i < 3 ? ab : sel }))];
    expect(gradeSelection(rows).checks.loses_at_most_2pct).toBe(false);
  });
});

describe("LX-0002 grader (frozen before grading)", () => {
  it("only compile_failed counts as a wasted run", () => {
    expect(run5Truth({ state: "abstained", reason: "compile_failed" })).toBe("compile_failed");
    expect(run5Truth({ state: "abstained", reason: "output_invalid" })).toBe("other");
    expect(run5Truth({ state: "ran" })).toBe("ran");
  });
  it("online part B learns only from runs it chose to make", () => {
    const files = Array.from({ length: 6 }, (_x, i) => ({ id: `s${i}`, source: src("^0.5.0"), truth: "compile_failed" as const }));
    const b = partB([], files);
    expect(b.rows.map((r) => r.candidate.decision)).toEqual(["select", "select", "select", "abstain", "abstain", "abstain"]);
    expect(b.learned_records).toBe(3);
  });
  it("needs part A and part B to pass", () => {
    const g = (verdict: string) => ({ verdict } as never);
    expect(decideLX0002(g("pass"), g("pass"))).toBe("pass");
    expect(decideLX0002(g("pass"), g("fail"))).toBe("fail");
    expect(decideLX0002(g("insufficient"), g("pass"))).toBe("insufficient");
  });
});

describe("LX-0002 amendment A1 (regression: the SolidiFI runner never started Slither)", () => {
  it("the runner registers the tool host before running and stops on tool_unavailable instead of recording it as an outcome", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync(new URL("../../../../../eval/loop/run-solidifi-slither.ts", import.meta.url), "utf8");
    const reg = text.indexOf('import("../../apps/api/src/engine/tools/tool-host/register.js")'); const run = text.indexOf("slitherRawRunner(image)");
    expect(reg).toBeGreaterThan(0); expect(reg).toBeLessThan(run);
    expect(text).toContain('r.code === "tool_unavailable"');
  });
});
