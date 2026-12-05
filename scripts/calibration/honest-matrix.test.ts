import { describe, expect, it } from "vitest";
import { bucketLabel, headlineLabel, honest, scopeLabel, type Matrix } from "./honest-matrix.js";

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
    expect(h.headline).toEqual({ detected_line_strict_class_strict: 1, of: 5, file: 3 });
    expect(h.per_engine.union).toMatchObject({ scored: 5, file: 3, line_or_function: 2, line_strict: 2, function: 2, file_strict_class: 2, file_broadened_class: 1, line_strict_strict_class: 1 });
    expect(h.per_engine.slither.scored).toBe(4); // not_analysed is not scored
    expect(h.still_missed.by_reason).toEqual({ hit_elsewhere_or_broadened: 2, no_class_detector_fired: 1, slither_not_analysed: 1 });
    expect(h.no_class_detectors_on_missed).toEqual({ "solc-version": 1, timestamp: 1 });
    expect(h.still_missed.no_class_detector).toMatchObject({ solc_version: 1, solc_version_only: 0, class_related: 1 });
    expect(h.by_class.arithmetic).toMatchObject({ entries: 3, still_missed: 3, missed_with_no_class_detector: 1 });
  });

  it("labels (Grok 15 D): the headline, the scope and the no-class bucket read every number from the result", () => {
    const m: Matrix = { schema: "x", library: { entries: 1072, with_code: 153, without_code: { defihacklabs: 919 } }, rows: [
      row("a", "reentrancy", L({ hit_file: true, hit_line: true, hit_line_strict: true, hit_function: true, class_match: "strict" })),
      { ...row("b", "arithmetic", L({ hit_file: true })), source: "smartbugs-curated" },
      row("c", "arithmetic", L({}), ["solc-version"]),
    ] as Matrix["rows"] };
    const h = honest(m);
    expect(headlineLabel(h)).toBe("Library detection (seen data, development set, not a sealed result): 1/3 at the bug line (within 5 lines), strict class; file level 2/3. Union of Structural and Slither.");
    expect(scopeLabel(h)).toBe("The 3 are labelled entries with code (2 s and 1 SmartBugs-curated), not the 1,072-entry library (919 DeFiHackLabs entries have no code).");
    expect(bucketLabel(h, "no_class_detector_fired")).toBe("a Slither detector that maps to no class fired (mostly informational: solc-version 1 of 1)");
    expect(h.still_missed.no_class_detector).toMatchObject({ solc_version: 1, solc_version_only: 1, class_related: 0 });
  });
});
