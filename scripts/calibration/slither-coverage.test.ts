import { describe, expect, it } from "vitest";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";
import { reasonOf, summarise, type CoverageRow } from "./slither-coverage.js";

const PINNED = ["0.4.26", "0.8.33"];
describe("Q-018 Slither coverage", () => {
  it("each file that is not analysed gets exactly one reason", () => {
    expect(reasonOf(selectSolc("contract A {}", PINNED), { code: "compile_failed" })).toBe("no_pragma");
    expect(reasonOf(selectSolc("pragma solidity 0.5.16;\ncontract A {}", PINNED), { code: "compile_failed" })).toBe("no_pinned_solc");
    const ok = selectSolc("pragma solidity ^0.4.24;\ncontract A {}", PINNED);
    // runSlither's summary when the only file failed: "<path>: compile_failed" (solc error) or "<path>: tool_failed" (Slither itself)
    expect(reasonOf(ok, { code: "compile_failed", detail: "no file compiled: contracts/a.sol: compile_failed" })).toBe("compiler_error");
    expect(reasonOf(ok, { code: "compile_failed", detail: "no file compiled: contracts/a.sol: tool_failed" })).toBe("slither_crashed");
    expect(reasonOf(ok, { code: "timeout", detail: "killed" })).toBe("timeout");
    expect(reasonOf(ok, { code: "output_invalid", detail: "x" })).toBe("other");
  });
  it("summary: analysed, failure rate and reasons per set", () => {
    const row = (set: CoverageRow["set"], analysed: boolean, reason: CoverageRow["reason"] = null, solc: string | null = null): CoverageRow => ({ set, id: "x", sha256: "", pragmas: [], analysed, solc, reason, detail: null });
    const s = summarise([row("recovered", true, null, "0.8.19"), row("recovered", false, "no_pinned_solc"), row("recovered", false, "compiler_error"), row("recovered", true, null, "0.8.19"), row("smartbugs", true, null, "0.4.26")]);
    expect(s.recovered).toEqual({ files: 4, analysed: 2, not_analysed: 2, failure_rate: 0.5, by_reason: { no_pinned_solc: 1, compiler_error: 1 }, by_solc: { "0.8.19": 2 } });
    expect(s.smartbugs!.failure_rate).toBe(0);
  });
});
