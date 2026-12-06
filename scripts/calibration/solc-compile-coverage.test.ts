import { describe, expect, it } from "vitest";
import { previouslyFailed, subsetVersions, summariseCompile, type CompileRow } from "./solc-compile-coverage.js";

describe("Q-018 wide compile-only coverage", () => {
  it("takes only recovered rows that failed for a compiler reason", () => {
    const rows = [
      { set: "recovered", id: "a", analysed: false, reason: "no_pinned_solc" }, { set: "recovered", id: "b", analysed: false, reason: "compiler_error" },
      { set: "recovered", id: "c", analysed: false, reason: "no_pragma" }, { set: "recovered", id: "d", analysed: false, reason: "other" },
      { set: "recovered", id: "e", analysed: true, reason: null }, { set: "smartbugs", id: "f", analysed: false, reason: "no_pinned_solc" },
    ];
    expect(previouslyFailed(rows)).toEqual([{ id: "a", reason: "no_pinned_solc" }, { id: "b", reason: "compiler_error" }]);
  });
  it("a subset of solc versions must reuse the image lock's exact binaries", () => {
    const image = { artifacts: [{ name: "solc", version: "0.4.26", sha256: "aa" }, { name: "solc", version: "0.8.33", sha256: "bb" }, { name: "forge", version: "1", sha256: "cc" }] };
    expect(subsetVersions({ artifacts: [{ name: "solc", version: "0.8.33", sha256: "bb" }, { name: "forge", version: "2", sha256: "x" }] }, image)).toEqual(["0.8.33"]);
    expect(() => subsetVersions({ artifacts: [{ name: "solc", version: "0.8.33", sha256: "zz" }] }, image)).toThrow(/sha256/);
    expect(() => subsetVersions({ artifacts: [{ name: "solc", version: "0.5.0", sha256: "aa" }] }, image)).toThrow(/not in the image lock/);
  });
  it("summarises the outcome per earlier failure reason", () => {
    const row = (before: string, compiled: boolean, solc: string | null, reason: CompileRow["reason"] = null): CompileRow => ({ id: "x", sha256: "", before, pragmas: [], compiled, solc, tried: [], reason, detail: null });
    const s = summariseCompile([row("no_pinned_solc", true, "0.6.12"), row("no_pinned_solc", false, null, "no_pinned_solc"), row("compiler_error", false, null, "compiler_error"), row("compiler_error", true, "0.8.6")]);
    expect(s).toEqual({ files: 4, compiled: 2, not_compiled: 2, by_before_reason: { no_pinned_solc: { files: 2, compiled: 1, now: { compiled: 1, no_pinned_solc: 1 } }, compiler_error: { files: 2, compiled: 1, now: { compiler_error: 1, compiled: 1 } } }, by_solc: { "0.6.12": 1, "0.8.6": 1 } });
  });
});
