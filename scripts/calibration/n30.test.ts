import { describe, expect, it } from "vitest";
import { CANDIDATE, INCUMBENT, measure, spread, type Cell } from "./n30.js";

const f = (check: string, cls: string | null, fn: string | null = "f", lines = [10]) => ({ check, class: cls, function: fn, lines });
const cell = (entry: string, version: "vulnerable" | "fixed", findings: ReturnType<typeof f>[], state = "ran"): Cell => ({ entry, version, engine: "slither", state, findings });
const entries = [{ id: "t1", class: "time-manipulation" }, { id: "t2", class: "time-manipulation" }, { id: "r1", class: "reentrancy" }];

describe("N-30 class-map candidate (pure, on hand-made cells)", () => {
  const cells = [cell("t1", "vulnerable", [f("timestamp", null)]), cell("t2", "vulnerable", [f("solc-version", null)]), cell("t2", "fixed", [f("timestamp", null)]),
    cell("r1", "vulnerable", [f("timestamp", null), f("reentrancy-eth", "reentrancy")]), cell("r1", "fixed", [f("timestamp", null)]), cell("t1", "fixed", [], "failed")];
  it("the incumbent counts no timestamp finding; the candidate counts it for time-manipulation only", () => {
    expect(measure(cells, entries, INCUMBENT, "time-manipulation").recall).toMatchObject({ n: 2, detected: 0 });
    expect(measure(cells, entries, CANDIDATE, "time-manipulation").recall).toMatchObject({ n: 2, detected: 1 });
  });
  it("false alarms on fixed: a timestamp on a time-manipulation fix counts; on a reentrancy fix it does not (its class does not count there)", () => {
    expect(measure(cells, entries, CANDIDATE, "time-manipulation").fixed).toMatchObject({ analysed: 2, flagged: 1, entries: ["t2"] });
    expect(measure(cells, entries, INCUMBENT, "time-manipulation").fixed).toMatchObject({ analysed: 2, flagged: 0 });
  });
  it("location uses the label's function or lines within 5; spread counts timestamp by class and version", () => {
    const labels = { t1: { lines: [40], functions: ["g"] } };
    expect(measure(cells, entries, CANDIDATE, "time-manipulation", labels).recall).toMatchObject({ labelled: 1, at_location: 0 });
    expect(measure(cells, entries, CANDIDATE, "time-manipulation", { t1: { lines: [12], functions: [] } }).recall.at_location).toBe(1);
    expect(spread(cells, entries)).toEqual({ "time-manipulation": { vulnerable: 1, fixed: 1 }, reentrancy: { vulnerable: 1, fixed: 1 } });
  });
});
