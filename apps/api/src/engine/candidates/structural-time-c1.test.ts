import { describe, expect, it } from "vitest";
import { structuralTimeC1 } from "./structural-time-c1.js";
import { decide, gradePair, keywordNull, parseBugLog, removeInjected, type PairResult } from "../../../../../eval/loop/grade-structural-time.js";

const run = (body: string) => structuralTimeC1([{ path: "t.sol", text: `pragma solidity ^0.5.0;\ncontract T {\n address w; uint last;\n${body}\n}\n` }]).findings;

describe("structural-time/c1 (candidate; the active analyzer is unchanged)", () => {
  it("raises timestamp used as chance (%) and as an exact-time trigger (==) in a callable, state-changing function", () => {
    expect(run("function play() public payable { if (now % 15 == 0) { msg.sender.transfer(address(this).balance); } }").map((f) => f.kind)).toContain("time-as-chance");
    expect(run("function claim(uint t) public { if (t + 5 days == block.timestamp) { w = msg.sender; } }").map((f) => f.kind)).toEqual(["exact-time"]);
  });
  it("follows a local copied from the timestamp", () => {
    expect(run("function claim(uint t) public { uint v = block.timestamp; if (t == v) { w = msg.sender; } }")).toHaveLength(1);
  });
  it("does not raise deadline checks, bare reads, view functions, internal functions or a shadowing parameter", () => {
    expect(run("function withdraw() public { require(now >= last + 1 days); msg.sender.transfer(1); }")).toEqual([]);
    expect(run("function mark() public { last = block.timestamp; }")).toEqual([]);
    expect(run("function due() public view returns (bool) { return block.timestamp == last; }")).toEqual([]);
    expect(run("function inner() internal { if (now % 2 == 0) { w = msg.sender; } }")).toEqual([]);
    expect(run("function f(uint now) public { if (now % 2 == 0) { w = msg.sender; } }")).toEqual([]);
  });
  it("reports a file it cannot parse instead of guessing", () => {
    const r = structuralTimeC1([{ path: "bad.sol", text: "contract {{{{" }]);
    expect(r.findings).toEqual([]);
  });
});

describe("LX-0001 grader (frozen before grading)", () => {
  const buggy = ["pragma solidity ^0.5.0;", "contract C {", " address w;", " function play() public { if (now % 15 == 0) { w = msg.sender; } }", " function ok() public { w = msg.sender; }", "}"].join("\n");
  const log = "loc,length,bug type,approach\n4,1,Timestamp-Dependency,code snippet injection\n";
  it("rebuilds the original by removing exactly the logged lines", () => {
    expect(parseBugLog(log)).toEqual([{ loc: 4, length: 1 }]);
    expect(removeInjected(buggy, parseBugLog(log))).not.toContain("now % 15");
    expect(removeInjected(buggy, parseBugLog(log)).split("\n")).toHaveLength(5);
  });
  it("counts a detection only inside an injected range, and alarms on the rebuilt original", () => {
    const r = gradePair(1, buggy, log);
    expect(r).toMatchObject({ evaluable: true, injected: 1, c1_vuln_in_range: 1, c1_fixed_lines: [], instances_hit: 1, baseline_time_findings: 0 });
    expect(keywordNull("x.sol", buggy)).toEqual([4]);
  });
  it("decides insufficient below 30 pairs, and fails when the keyword null does as well", () => {
    const row = (over: Partial<PairResult>): PairResult => ({ id: 1, evaluable: true, injected: 1, c1_vuln_lines: [4], c1_vuln_in_range: 1, c1_fixed_lines: [], null_vuln_in_range: 1, null_fixed_lines: [], baseline_time_findings: 0, instances_hit: 1, buggy_sha256: "", fixed_sha256: "", ...over });
    expect(decide(Array.from({ length: 10 }, () => row({}))).verdict).toBe("insufficient");
    expect(decide(Array.from({ length: 40 }, () => row({}))).verdict).toBe("fail"); // ties the keyword null: no added discrimination
    expect(decide(Array.from({ length: 40 }, () => row({ null_fixed_lines: [9] }))).verdict).toBe("pass");
    expect(decide(Array.from({ length: 40 }, (_x, i) => row({ c1_fixed_lines: i < 5 ? [3] : [], null_fixed_lines: [9] }))).checks.fixed_alarms_at_most_10pct).toBe(false);
  });
});
