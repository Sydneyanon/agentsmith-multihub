import { describe, expect, it } from "vitest";
import { buildMatrix, buildRows, ENGINES, fixedResult, vulnResult, type CellLike } from "./calibration-matrix.js";

const cell = (entry: string, version: string, engine: string, state: string, outcome: string | null, code: string | null = null): CellLike => ({ entry, version, engine, state, outcome, code });
const all = (entry: string, version: string, spec: Record<string, [string, string | null, string?]>): CellLike[] =>
  ENGINES.map((g) => { const [s, o, c] = spec[g] ?? ["not_run", null, "x"]; return cell(entry, version, g, s, o, c ?? null); });

describe("calibration matrix", () => {
  it("maps each engine's cell to the fixed vocabulary", () => {
    expect(vulnResult(cell("a", "vulnerable", "slither", "ran", "detected")).result).toBe("detected");
    expect(vulnResult(cell("a", "vulnerable", "structural", "ran", "missed")).result).toBe("missed");
    expect(vulnResult(cell("a", "vulnerable", "weirdness", "ran", "flagged")).result).toBe("flagged_unclassified");
    expect(vulnResult(cell("a", "vulnerable", "apex", "ran", "quiet")).result).toBe("missed");
    expect(vulnResult(cell("a", "vulnerable", "foundry", "ran", "supports")).result).toBe("reproduced");
    expect(vulnResult(cell("a", "vulnerable", "foundry", "ran", "weakens"))).toMatchObject({ result: "not_reproduced", reason: "weakens" });
    expect(vulnResult(cell("a", "vulnerable", "slither", "abstained", null, "compile_failed"))).toMatchObject({ result: "not_analysed", reason: "abstained:compile_failed" });
    expect(vulnResult(cell("a", "vulnerable", "foundry", "not_applicable", null)).result).toBe("not_applicable");
    expect(vulnResult(undefined).result).toBe("not_analysed");
    expect(fixedResult(cell("a", "fixed", "slither", "ran", "false-alarm")).result).toBe("false_positive");
    expect(fixedResult(cell("a", "fixed", "apex", "ran", "fired")).result).toBe("false_positive");
    expect(fixedResult(cell("a", "fixed", "structural", "ran", "quiet")).result).toBe("rejected_fixed");
    expect(fixedResult(undefined).result).toBe("no_fixed_version");
  });

  it("never counts a class-less flag as a detection", () => {
    const rows = buildRows(all("w", "vulnerable", { structural: ["ran", "missed"], slither: ["ran", "missed"], weirdness: ["ran", "flagged"], apex: ["ran", "fired"], foundry: ["not_applicable", null] }),
      [{ id: "w", source: "s", class: "reentrancy" }]);
    expect(rows[0]).toMatchObject({ status: "flagged_only", detected_by: [], flagged_by: ["weirdness", "apex"] });
  });

  it("separates missed from not analysed, and reports false positives on fixed versions", () => {
    const cells = [
      ...all("m", "vulnerable", { structural: ["ran", "missed"], slither: ["abstained", null, "compile_failed"], weirdness: ["ran", "quiet"], apex: ["ran", "quiet"], foundry: ["not_applicable", null] }),
      ...all("n", "vulnerable", {}),
      ...all("d", "vulnerable", { slither: ["ran", "detected"], foundry: ["ran", "supports"] }),
      ...all("d", "fixed", { slither: ["ran", "false-alarm"], structural: ["ran", "quiet"] }),
    ];
    const m = buildMatrix(cells, [{ id: "m", source: "s", class: "c" }, { id: "n", source: "s", class: "c" }, { id: "d", source: "syn", class: "c" }, { id: "z", source: "dfhl", class: "c" }], { cells_sha256: "x", entries_sha256: "y" });
    const r = Object.fromEntries(m.rows.map((x) => [x.entry, x]));
    expect(r.m!.status).toBe("missed");
    expect(r.n!.status).toBe("not_analysed");
    expect(r.d).toMatchObject({ status: "detected", detected_by: ["slither"], reproduced_by: ["foundry"], false_positive_by: ["slither"], has_fixed: true });
    expect(m.totals).toMatchObject({ fixed_versions: 1, fixed_false_positive: 1, by_status: { missed: 1, not_analysed: 1, detected: 1 } });
    expect(m.library).toEqual({ entries: 4, with_code: 3, without_code: { dfhl: 1 } });
  });

  it("refuses duplicate cells and unknown outcomes rather than guessing", () => {
    const c = cell("a", "vulnerable", "slither", "ran", "detected");
    expect(() => buildRows([c, c], [{ id: "a", source: "s", class: "c" }])).toThrow(/duplicate/);
    expect(() => vulnResult(cell("a", "vulnerable", "slither", "ran", "maybe"))).toThrow(/unexpected/);
  });
});

describe("N-11: line, function and class-match scoring", () => {
  it("separates a file-level hit from a line and function hit, strict from broadened, and lists unmapped Slither signal", () => {
    const f = (cls: string | null, fn: string | null, lines: number[], check?: string) => ({ class: cls, function: fn, lines, ...(check ? { check } : {}) });
    const cells: CellLike[] = [
      { ...cell("a", "vulnerable", "structural", "ran", "detected"), findings: [f("tx-origin", "other", [80])] },                       // broadened, far away
      { ...cell("a", "vulnerable", "slither", "ran", "detected"), findings: [f("access-control", "withdraw", [30, 31, 32]), f(null, "play", [5], "timestamp")] },
      ...all("a", "vulnerable", { weirdness: ["ran", "quiet"], apex: ["ran", "quiet"], foundry: ["not_applicable", null] }).filter((c) => !["structural", "slither"].includes(c.engine)),
    ];
    const m = buildMatrix(cells, [{ id: "a", source: "smartbugs-curated", class: "access-control" }], { cells_sha256: "x", entries_sha256: "y" }, null, { a: { lines: [31], functions: ["withdraw"] } });
    const r = m.rows[0]!;
    expect(r.location!.structural).toEqual({ hit_file: true, hit_line: false, hit_line_strict: false, hit_function: false, class_match: "broadened" });
    expect(r.location!.slither).toEqual({ hit_file: true, hit_line: true, hit_line_strict: true, hit_function: true, class_match: "strict" });
    expect(r.location!.union).toEqual({ hit_file: true, hit_line: true, hit_line_strict: true, hit_function: true, class_match: "strict" });
    expect(r.unmapped_signal).toEqual(["timestamp"]);
    expect(m.totals.location.by.structural).toMatchObject({ scored: 1, file: 1, line: 0, line_strict: 0, function: 0, broadened: 1 });
    expect(m.totals.unmapped_signal).toEqual({ timestamp: 1 });
  });
  it("a line within 5 counts, 6 away does not; no label means no location score", () => {
    const at = (line: number) => buildRows([{ ...cell("b", "vulnerable", "structural", "ran", "detected"), findings: [{ class: "reentrancy", function: "x", lines: [line] }] }],
      [{ id: "b", source: "s", class: "reentrancy" }], { b: { lines: [20], functions: ["withdraw"] } })[0]!.location!.structural!.hit_line;
    expect([at(15), at(25), at(14), at(26)]).toEqual([true, true, false, false]);
    expect(buildRows([cell("c", "vulnerable", "structural", "ran", "missed")], [{ id: "c", source: "s", class: "reentrancy" }])[0]!.location).toBeNull();
  });
  it("hit_line is line-or-function; hit_line_strict needs a line within 5 (Grok, Phase 1 verification)", () => {
    const loc = (line: number, fn: string) => buildRows([{ ...cell("d", "vulnerable", "structural", "ran", "detected"), findings: [{ class: "reentrancy", function: fn, lines: [line] }] }],
      [{ id: "d", source: "s", class: "reentrancy" }], { d: { lines: [20], functions: ["withdraw"] } })[0]!.location!.structural!;
    expect(loc(90, "withdraw")).toMatchObject({ hit_line: true, hit_line_strict: false, hit_function: true });
    expect(loc(22, "other")).toMatchObject({ hit_line: true, hit_line_strict: true, hit_function: false });
    expect(loc(90, "other")).toMatchObject({ hit_line: false, hit_line_strict: false, hit_function: false });
  });
});
