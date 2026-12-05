import { describe, expect, it } from "vitest";
import { groupByCapability, missTable, type Pair } from "./misses.js";
import type { Row } from "../loop/calibration-matrix.js";

// Pure: the miss table and the grouping, on hand-made rows.
const res = (result: string, reason: string | null = null) => ({ result, reason, detail: null });
const row = (entry: string, cls: string, over: Partial<Row> = {}): Row => ({ entry, source: "real-pair", class: cls,
  vulnerable: { structural: res("missed"), slither: res("missed"), weirdness: res("missed"), apex: res("missed"), foundry: res("not_analysed", "skipped") } as never,
  fixed: {} as never, status: "missed", detected_by: [], reproduced_by: [], flagged_by: [], false_positive_by: [], has_fixed: true, location: null, unmapped_signal: [], ...over });
const pair = (id: string, cls: string): Pair => ({ id, project: "p/q", class: cls, title: id, location: { contract: "C", function: "f" }, provenance: { pragma: "solidity ^0.8.20" }, confirmation: { levels: ["fix-commit"] } });
const loc = (hit_file: boolean, hit_line: boolean) => ({ hit_file, hit_line, hit_line_strict: false, hit_function: hit_line, class_match: hit_file ? ("strict" as const) : null });

describe("Phase 2 miss table", () => {
  const rows = [
    row("a-hit", "reentrancy", { location: { structural: loc(true, true), slither: null, union: loc(true, true) } }),
    row("b-silent-reentrancy", "reentrancy"),
    row("c-silent-signature", "signature"),
    row("d-silent-signature", "signature"),
    row("e-weird", "arithmetic", { flagged_by: ["weirdness"] as never }),
    row("f-unmapped", "signature", { unmapped_signal: ["solc-version"] }),
    row("g-file", "reentrancy", { location: { structural: loc(true, false), slither: null, union: loc(true, false) } }),
    row("h-unmapped", "time-manipulation", { unmapped_signal: ["solc-version", "timestamp"] }),
  ];
  const ms = missTable(rows, rows.map((r) => pair(r.entry, r.class)));
  it("a location hit is not a miss; reasons follow the scoreboard's missReason order", () => {
    expect(ms.map((m) => [m.id, m.reason])).toEqual([["b-silent-reentrancy", "no_capability"], ["c-silent-signature", "no_capability"], ["d-silent-signature", "no_capability"],
      ["e-weird", "flagged_without_class"], ["f-unmapped", "unmapped_detector_fired"], ["g-file", "file_level_only"], ["h-unmapped", "unmapped_detector_fired"]]);
  });
  it("closest engine, pragma, capability and route", () => {
    const by = Object.fromEntries(ms.map((m) => [m.id, m]));
    expect(by["b-silent-reentrancy"]!.closest.engines).toEqual(["structural", "slither"]);
    expect(by["c-silent-signature"]!.closest).toEqual({ engines: [], why: "no engine claims this class" });
    expect(by["e-weird"]!.closest.engines).toEqual(["weirdness"]);
    expect(by["f-unmapped"]!.closest.engines).toEqual(["solc-version"]);
    expect(by["g-file"]!.closest.engines).toEqual(["structural"]);
    expect(by["b-silent-reentrancy"]!.pragma).toBe("^0.8.20");
    // only informational detectors fired (solc-version): nothing to map, an engine candidate; a Low detector (timestamp) is a mapping question
    expect(ms.map((m) => m.route)).toEqual(["engine-candidate", "engine-candidate", "engine-candidate", "engine-candidate", "engine-candidate", "function-attribution", "N-30"]);
    expect(by["f-unmapped"]!.closest.why).toMatch(/only Slither informational detectors fired/);
    expect(by["c-silent-signature"]!.needed_capability).toBe("solidity-signature");
  });
  it("no_capability groups: biggest first, then by name; a pair without a record is an error", () => {
    expect(groupByCapability(ms).map((g) => [g.needed_capability, g.count, g.claimed_by])).toEqual([["solidity-signature", 2, []], ["solidity-reentrancy", 1, ["structural", "slither"]]]);
    expect(() => missTable([row("x", "reentrancy")], [])).toThrow(/no pair record/);
  });
});
