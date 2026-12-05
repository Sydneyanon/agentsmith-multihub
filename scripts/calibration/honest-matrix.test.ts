import { describe, expect, it } from "vitest";
import { honest, type Matrix } from "./honest-matrix.js";

const L = (o: Partial<{ hit_file: boolean; hit_line: boolean; hit_line_strict: boolean; hit_function: boolean; class_match: "strict" | "broadened" | null }>) => ({ hit_file: false, hit_line: false, hit_line_strict: false, hit_function: false, class_match: null, ...o });
const row = (entry: string, cls: string, union: ReturnType<typeof L>, unmapped: string[] = [], slither = "missed") => ({ entry, source: "s", class: cls, status: "x", unmapped_signal: unmapped,
  vulnerable: { slither: { result: slither }, structural: { result: "missed" } }, location: { structural: union, slither: union, union } });

describe("honest matrix (B5)", () => {
  it("counts file, line and class levels separately and splits the misses by reason", () => {
    const m: Matrix = { schema: "x", rows: [
      row("a", "reentrancy", L({ hit_file: true, hit_line: true, hit_line_strict: true, hit_function: true, class_match: "strict" })),
      row("b", "reentrancy", L({ hit_file: true, hit_line: true, hit_function: true, class_match: "strict" })), // function only: not strict line
      row("c", "arithmetic", L({ hit_file: true, hit_line_strict: true, class_match: "broadened" })), // broadened class: not counted
      row("d", "arithmetic", L({}), ["solc-version", "timestamp"]),
      row("e", "arithmetic", L({}), [], "not_analysed"),
      { entry: "f", source: "s", class: "other", status: "x", vulnerable: {}, location: null },
    ] as Matrix["rows"] };
    const h = honest(m);
    expect(h.labelled).toBe(5); expect(h.unlabelled).toBe(1);
    expect(h.headline).toEqual({ detected_line_strict_class_strict: 1, of: 5 });
    expect(h.per_engine.union).toMatchObject({ scored: 5, file: 3, line_or_function: 2, line_strict: 2, function: 2, file_strict_class: 2, file_broadened_class: 1, line_strict_strict_class: 1 });
    expect(h.per_engine.slither.scored).toBe(4); // not_analysed is not scored
    expect(h.still_missed.by_reason).toEqual({ hit_elsewhere_or_broadened: 2, unmapped_detector_fired: 1, slither_not_analysed: 1 });
    expect(h.unmapped_detectors_on_missed).toEqual({ "solc-version": 1, timestamp: 1 });
    expect(h.by_class.arithmetic).toMatchObject({ entries: 3, still_missed: 3, missed_with_unmapped_detector: 1 });
  });
});
