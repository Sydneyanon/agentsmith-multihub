import { describe, expect, it } from "vitest";
import { buildRows, type CellLike } from "../loop/calibration-matrix.js";
import { confirmed, metricDetected, metricImprovements, metricReproduced, missReason } from "./scoreboard.js";

const cell = (entry: string, engine: string, outcome: string | null, extra: Partial<CellLike> = {}): CellLike => ({ entry, version: "vulnerable", engine, state: "ran", code: null, outcome, findings: [], ...extra });

describe("Phase 1 scoreboard metrics", () => {
  it("counts as confirmed only report, fix-commit or poc, never the dataset", () => {
    expect(confirmed({ id: "a", source: "s", class: "c", confirmation: { level: "dataset" } })).toBe(false);
    expect(confirmed({ id: "a", source: "s", class: "c" }, ["report", "fix-commit"])).toBe(true);
    expect(confirmed({ id: "a", source: "s", class: "c", confirmation: { level: "poc" } })).toBe(true);
  });
  it("detects at the labelled function, splits misses by the first reason that applies", () => {
    const f = (cls: string, fn: string, line: number) => ({ class: cls, function: fn, lines: [line] });
    const cells = [
      cell("hit", "structural", "detected", { findings: [f("reentrancy", "withdraw", 10)] }), cell("hit", "slither", "missed"),
      cell("elsewhere", "structural", "detected", { findings: [f("reentrancy", "other", 99)] }), cell("elsewhere", "slither", "missed"),
      cell("unmapped", "structural", "missed"), cell("unmapped", "slither", "missed", { findings: [{ class: null, check: "reentrancy-unlimited-gas", function: "withdraw", lines: [10] }] }),
      cell("flagged", "structural", "missed"), cell("flagged", "slither", "missed"), cell("flagged", "weirdness", "flagged"),
      cell("none", "structural", "missed"), cell("none", "slither", "missed"),
      { ...cell("norun", "structural", null), state: "abstained", code: "x" }, { ...cell("norun", "slither", null), state: "failed", code: "y" },
    ];
    const ids = ["hit", "elsewhere", "unmapped", "flagged", "none", "norun"];
    const labels = Object.fromEntries(ids.map((i) => [i, { lines: [], functions: ["withdraw"] }]));
    const rows = buildRows(cells, ids.map((id) => ({ id, source: "real-pair", class: "reentrancy" })), labels);
    expect(Object.fromEntries(rows.filter((r) => !r.location?.union?.hit_line).map((r) => [r.entry, missReason(r)]))).toEqual({ elsewhere: "file_level_only", unmapped: "unmapped_detector_fired", flagged: "flagged_without_class", none: "no_capability", norun: "did_not_run" });
    const m = metricDetected(rows);
    expect(m.detected).toMatchObject({ n: 6, at_location: 1, strict_class: 1, file_level: 2 });
    expect(m.still_missed).toEqual({ n: 6, missed: 5, by_reason: { did_not_run: 1, file_level_only: 1, unmapped_detector_fired: 1, flagged_without_class: 1, no_capability: 1 } });
  });
  it("reproduced = Foundry supports the vulnerable version and not the fixed twin", () => {
    const c = (e: string, v: string, o: string) => ({ entry: e, version: v, engine: "foundry", state: "ran", code: null, outcome: o });
    expect(metricReproduced([c("a", "vulnerable", "supports"), c("a", "fixed", "weakens"), c("b", "vulnerable", "supports"), c("b", "fixed", "supports"), c("d", "vulnerable", "inconclusive")]))
      .toEqual({ n_vulnerable: 3, n_foundry_ran: 3, reproduced: 1, fixed_twin_also_supports: 1 });
  });
  it("improvements: a Sentinel confirmation counts only on held-out with fixed controls; Grok and TSK separately", () => {
    expect(metricImprovements([{ id: "a", verdict: "pass", sentinel: { verdict: "confirmed-with-limits" }, approval: "awaiting" }, { id: "b", verdict: "fail" }, { id: "c", verdict: null }]))
      .toEqual({ n: 3, graded: 2, sentinel_confirmed_on_heldout_with_fixed_controls: 0, grok_verified: 0, tsk_merged: 0 });
  });
});
