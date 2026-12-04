import { describe, expect, it } from "vitest";
import { authorStage6, deriveS6, RAND2_STAKES, STAGE6_CANDIDATES, STAGE6_CHEATCODES, type CandidateId6 } from "./candidates-stage6.js";
import { CHEATCODE_ALLOW, TEMPLATES } from "./registry.js";
import { cheatcodesUsed, type AbiEntry } from "./template-author.js";
import type { ForgeResult } from "./derive.js";

const fn = (name: string, inputs: string[], mut = "nonpayable"): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability: mut });
const author = (id: CandidateId6, abi: AbiEntry[], bytecode = "6080604052") => authorStage6(id, { file: "T.sol", contract: "T", abi, bytecode, compiler: "solc 0.4.26" });
const results = (key: string, obs: Record<string, boolean | null>): ForgeResult[] => Object.entries(obs).flatMap(([o, v]) => [
  { test: `test/S6.t.sol:S6::test_${key}_${o}_yes()`, passed: v === true, reason: null }, { test: `test/S6.t.sol:S6::test_${key}_${o}_no()`, passed: v === false, reason: null }]);
const derive = (id: CandidateId6, obs: Record<string, boolean | null>, verified = true, second?: Record<string, boolean | null>) =>
  deriveS6(id, { anchor: "f()", key: "k0" }, results("k0", obs), results("k0", second ?? obs), Object.keys(obs), verified);
const A = (o: Partial<Record<"deployed" | "preHuge" | "accepted" | "zeroHuge" | "inflated" | "wrapped", boolean>>) =>
  ({ deployed: true, preHuge: false, accepted: true, zeroHuge: false, inflated: false, wrapped: false, ...o });
const R = (o: Partial<Record<"deployed" | "accepted" | "won" | "allWin", boolean>>) => ({ deployed: true, accepted: true, won: false, allWin: false, ...o });

describe("Stage 6 development candidates (measurement only, never evidence)", () => {
  it("are not registered templates and add no cheatcode beyond roll, warp and prevrandao", () => {
    for (const id of Object.keys(STAGE6_CANDIDATES)) expect(Object.keys(TEMPLATES)).not.toContain(id);
    expect([...CHEATCODE_ALLOW].sort()).toEqual(["deal", "etch", "load", "prank", "revertToState", "snapshotState"]);
    expect(STAGE6_CHEATCODES.filter((c) => !CHEATCODE_ALLOW.includes(c as never))).toEqual(["roll", "warp", "prevrandao"]);
    for (const [id, abi] of [["T-ARITH@1c", [fn("transfer", ["address", "uint256"])]], ["T-RAND@2c", [fn("play", ["uint8"], "payable")]]] as const) {
      const a = author(id, [...abi]); if (!a.ok) throw new Error(a.reason);
      expect(cheatcodesUsed(a.content).every((c) => (STAGE6_CHEATCODES as readonly string[]).includes(c))).toBe(true);
      expect(a.content).toMatch(/MEASUREMENT ONLY, not registered, never evidence/);
    }
  });
  it("abstains without bytecode, without an applicable function, and on unsupported constructors", () => {
    expect(author("T-ARITH@1c", [fn("transfer", ["address", "uint256"])], "")).toMatchObject({ ok: false });
    expect(author("T-ARITH@1c", [fn("name", ["string"]), fn("total", [], "view")])).toMatchObject({ ok: false, reason: expect.stringMatching(/uint256/) });
    expect(author("T-ARITH@1c", [fn("f", ["uint256", "bytes"])])).toMatchObject({ ok: false });
    expect(author("T-RAND@2c", [fn("play", ["uint256", "uint256"], "payable")])).toMatchObject({ ok: false });
    expect(author("T-RAND@2c", [{ type: "constructor", inputs: [{ type: "string" }], stateMutability: "nonpayable" } as AbiEntry, fn("play", [], "payable")])).toMatchObject({ ok: false, reason: expect.stringMatching(/constructor/) });
  });
  it("T-ARITH@1c tries address inputs as the attacker and a third party, and every wrapping value", () => {
    const a = author("T-ARITH@1c", [fn("transfer", ["address", "uint256"])]); if (!a.ok) throw new Error(a.reason);
    expect(a.content).toMatch(/\[ATTACKER, HONEST\]/);
    expect(a.content).toMatch(/2\*\*255/); expect(a.content).toMatch(/type\(uint256\)\.max \/ 1e18 \+ 1/);
  });
  it("T-RAND@2c bets wei-level stakes and 32 block contexts", () => {
    expect(RAND2_STAKES).toContain("10");
    const a = author("T-RAND@2c", [fn("play", [], "payable")]); if (!a.ok) throw new Error(a.reason);
    expect(a.content).toMatch(/c < 32/);
  });
  it("T-ARITH@1c: supports only on attacker-keyed inflation; controls and plain wraps never support", () => {
    expect(derive("T-ARITH@1c", A({ inflated: true, wrapped: true }))).toMatchObject({ outcome: "supports", code: "oracle_fired" });
    expect(derive("T-ARITH@1c", A({ inflated: true, preHuge: true }))).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-ARITH@1c", A({ inflated: true, zeroHuge: true }))).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-ARITH@1c", A({ wrapped: true }))).toMatchObject({ outcome: "inconclusive", code: "mechanism_without_impact" });
    expect(derive("T-ARITH@1c", A({ accepted: false }))).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(derive("T-ARITH@1c", A({}))).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
  });
  it("T-RAND@2c: a constant guess winning everywhere is a control failure; an attempt that never bets is not a negative", () => {
    expect(derive("T-RAND@2c", R({ won: true }))).toMatchObject({ outcome: "supports" });
    expect(derive("T-RAND@2c", R({ won: true, allWin: true }))).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-RAND@2c", R({ accepted: false }))).toMatchObject({ outcome: "inconclusive", code: "attack_not_executed" });
    expect(derive("T-RAND@2c", R({}))).toMatchObject({ outcome: "weakens" });
  });
  it("never supports with an unverified toolchain, a non-deterministic rerun or a failed harness", () => {
    expect(derive("T-ARITH@1c", A({ inflated: true }), false)).toMatchObject({ outcome: "inconclusive", code: "tool_unverified" });
    expect(derive("T-ARITH@1c", A({ inflated: true }), true, A({}))).toMatchObject({ outcome: "inconclusive", code: "non_deterministic" });
    expect(derive("T-ARITH@1c", A({ deployed: false, inflated: true }))).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
  });
});
