import { describe, expect, it } from "vitest";
import { freeze, previouslyMissedNowDetected, serialise, type RunSet } from "./baseline.js";

const fp = (code: string) => ({ structural: { code_sha256: code }, slither: { code_sha256: code } });
const set = (name: string, code = "c1", lock = "L"): RunSet => ({
  name, cells_sha256: `cells-${name}`, entries_sha256: `entries-${name}`, fingerprints: fp(code), lock_sha256: lock,
  cells: [
    { entry: "b", version: "vulnerable", engine: "structural", state: "ran", outcome: "missed" },
    { entry: "a", version: "vulnerable", engine: "structural", state: "ran", outcome: "detected" },
    { entry: "a", version: "vulnerable", engine: "slither", state: "error", outcome: null },
  ],
});

describe("frozen per-engine baselines (CLAUDE-BRIEF Q-004)", () => {
  it("writes one byte-stable file per engine, whatever the cell order", () => {
    const a = freeze([set("dev")]); const r = set("dev"); r.cells.reverse(); const b = freeze([r]);
    expect([...a.keys()]).toEqual(["slither", "structural"]);
    expect(serialise(a.get("structural"))).toBe(serialise(b.get("structural")));
    expect(a.get("structural")!.cells.map((c) => c.entry)).toEqual(["a", "b"]);
  });
  it("refuses sets produced by different engine code or tools locks", () => {
    expect(() => freeze([set("x", "c1"), set("y", "c2")])).toThrow(/different engine code/);
    expect(() => freeze([set("x", "c1", "L1"), set("y", "c1", "L2")])).toThrow(/different tools locks/);
  });
  it("counts previously missed now detected on comparable entries only, excluding the entries used to build a change", () => {
    const base = freeze([set("dev")]).get("structural")!;
    const now = [
      { set: "dev", entry: "a", version: "vulnerable", state: "ran", outcome: "detected" },
      { set: "dev", entry: "b", version: "vulnerable", state: "ran", outcome: "detected" },
      { set: "dev", entry: "z", version: "vulnerable", state: "ran", outcome: "detected" },
    ];
    expect(previouslyMissedNowDetected(base, now)).toEqual({ comparable: 2, now_detected: ["dev|b"] });
    expect(previouslyMissedNowDetected(base, now, new Set(["b"]))).toEqual({ comparable: 1, now_detected: [] });
  });
});
