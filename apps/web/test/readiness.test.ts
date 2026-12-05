// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isReadiness, readinessBar, type Readiness, type ReadinessGate } from "../src/readiness.js";

const gate = (id: string, status: ReadinessGate["status"]): ReadinessGate => ({ id, label: `Gate ${id}`, version: 1, status, live: `live ${id}`,
  source: status === "in progress" ? [] : [{ path: "eval/x.json", commit: "abc1234", sha256: "0".repeat(64) }],
  thresholds: [{ rule: "r", set_by: status === "threshold not set" ? null : "TSK", holds: status === "pass" ? true : status === "fail" ? false : null, reading: "reading" }] });
const r: Readiness = { schema: "agentsmith-readiness/1", passed: 1, total: 4, rule: "Gates passed out of all gates.", defs: { path: "eval/loop/readiness-gates.json", commit: "abc1234" },
  gates: [gate("G1", "pass"), gate("G2", "fail"), gate("G3", "in progress"), gate("G4", "threshold not set")] };

describe("readiness bar", () => {
  it("shows gates passed out of all gates, one segment per gate, and every gate's status, live number and source", () => {
    const el = readinessBar(r);
    expect(el.textContent).toContain("1 of 4 gates passed");
    expect(el.querySelectorAll(".rd-seg")).toHaveLength(4);
    expect([...el.querySelectorAll(".rd-status")].map((x) => x.textContent)).toEqual(["pass", "fail", "in progress", "threshold not set"]);
    expect(el.textContent).toContain("live G2"); expect(el.textContent).toContain("eval/x.json @ abc1234");
    expect(el.textContent).toContain("set by nobody yet"); expect(el.textContent).toContain("Source: none yet");
  });
  it("says it is not available when the release has no record, and rejects a malformed one", () => {
    expect(readinessBar(null).textContent).toContain("Not available");
    expect(isReadiness({ gates: [] })).toBe(false); expect(isReadiness(r)).toBe(true);
  });
});
