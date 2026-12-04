import { describe, expect, it } from "vitest";
import { authorStage5, ctorArgs, deriveS5, STAGE5_CANDIDATES, STAGE5_CHEATCODES, STAGE5_CHEATCODES_ALL, versionOutcome, type CandidateId } from "./candidates-stage5.js";
import { contractsIn } from "./candidates-stage5-run.js";
import { CHEATCODE_ALLOW, TEMPLATES } from "./registry.js";
import { cheatcodesUsed, type AbiEntry } from "./template-author.js";
import type { ForgeResult } from "./derive.js";

const fn = (name: string, inputs: string[], mut = "nonpayable"): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability: mut });
const ctor = (inputs: string[], mut = "nonpayable"): AbiEntry => ({ type: "constructor", inputs: inputs.map((type) => ({ type })), stateMutability: mut } as AbiEntry);
const author = (id: CandidateId, abi: AbiEntry[], bytecode = "6080604052") => authorStage5(id, { file: "T.sol", contract: "T", abi, bytecode, compiler: "solc 0.4.26" });
/** forge results for one anchor key whose observations take the given values (true: only _yes passes; false: only _no passes) */
const results = (key: string, obs: Record<string, boolean | null>): ForgeResult[] => Object.entries(obs).flatMap(([o, v]) => [
  { test: `test/S5.t.sol:S5::test_${key}_${o}_yes()`, passed: v === true, reason: null }, { test: `test/S5.t.sol:S5::test_${key}_${o}_no()`, passed: v === false, reason: null }]);
const derive = (id: CandidateId, obs: Record<string, boolean | null>, verified = true, second?: Record<string, boolean | null>) =>
  deriveS5(id, { anchor: "f()", key: "k0" }, results("k0", obs), results("k0", second ?? obs), Object.keys(obs), verified);

describe("Stage 5 candidates (measurement only)", () => {
  it("are not registered templates and the frozen allow-list is unchanged", () => {
    for (const id of Object.keys(STAGE5_CANDIDATES)) expect(Object.keys(TEMPLATES)).not.toContain(id);
    expect([...CHEATCODE_ALLOW].sort()).toEqual(["deal", "etch", "load", "prank", "revertToState", "snapshotState"]);
    expect(STAGE5_CHEATCODES.filter((c) => !CHEATCODE_ALLOW.includes(c as never))).toEqual(["roll", "warp", "prevrandao"]);
  });
  it("uses the frozen allow-list plus roll and warp (a realistic block) only; T-RAND@1c also prevrandao", () => {
    expect(STAGE5_CHEATCODES_ALL.filter((c) => !CHEATCODE_ALLOW.includes(c as never))).toEqual(["roll", "warp"]);
    const reent = author("T-REENT@1c", [fn("deposit", [], "payable"), fn("withdraw", ["uint256"])]); if (!reent.ok) throw new Error(reent.reason);
    expect(cheatcodesUsed(reent.content).filter((c) => !CHEATCODE_ALLOW.includes(c as never)).sort()).toEqual(["roll", "warp"]);
    expect(reent.content).toMatch(/vm\.roll\(18000000\); vm\.warp\(1700000000\);/);
    const rand = author("T-RAND@1c", [fn("play", ["uint8"], "payable")]); if (!rand.ok) throw new Error(rand.reason);
    expect(cheatcodesUsed(rand.content).filter((c) => !CHEATCODE_ALLOW.includes(c as never)).sort()).toEqual(["prevrandao", "roll", "warp"]);
    for (const id of ["T-TXORIGIN@1c", "T-DELEGATE@1c"] as const) {
      const a = author(id, [fn("setOwner", ["address"]), fn("forward", ["address", "bytes"])]); if (!a.ok) throw new Error(a.reason);
      expect(cheatcodesUsed(a.content).every((c) => (STAGE5_CHEATCODES_ALL as readonly string[]).includes(c))).toBe(true);
    }
  });
  it("abstains without creation bytecode, on constructor types outside the policy, and without an applicable function", () => {
    expect(author("T-REENT@1c", [fn("deposit", [], "payable"), fn("withdraw", [])], "")).toMatchObject({ ok: false });
    expect(author("T-REENT@1c", [ctor(["string"]), fn("deposit", [], "payable"), fn("withdraw", [])])).toMatchObject({ ok: false, reason: expect.stringMatching(/constructor/) });
    expect(author("T-REENT@1c", [fn("withdraw", [])])).toMatchObject({ ok: false, reason: expect.stringMatching(/payable/) });
    expect(author("T-RAND@1c", [fn("play", ["uint256", "uint256"], "payable")])).toMatchObject({ ok: false });
    expect(author("T-DELEGATE@1c", [fn("run", ["uint256"])])).toMatchObject({ ok: false });
  });
  it("encodes constructor arguments by the fixed policy and appends them to the original creation code", () => {
    expect(ctorArgs([fn("f", [])])).toBe("");
    expect(ctorArgs([ctor(["address", "uint256", "bool", "int8"])])).toBe("abi.encode(DEPLOYER, uint256(1), true, int8(1))");
    expect(ctorArgs([ctor(["bytes32"])])).toBeNull();
    const a = author("T-REENT@1c", [ctor(["address"]), fn("deposit", [], "payable"), fn("withdraw", [])]); if (!a.ok) throw new Error(a.reason);
    expect(a.content).toMatch(/abi\.encodePacked\(CODE, abi\.encode\(DEPLOYER\)\)/);
    const b = author("T-REENT@1c", [fn("deposit", [], "payable"), fn("withdraw", [])]); if (!b.ok) throw new Error(b.reason);
    expect(b.content).toMatch(/bytes memory c = CODE;/);
  });
  it("caps the anchors and names every test by anchor key", () => {
    const many = [fn("deposit", [], "payable"), ...Array.from({ length: 20 }, (_, i) => fn(`w${i}`, []))];
    const a = author("T-REENT@1c", many); if (!a.ok) throw new Error(a.reason);
    expect(a.anchors.length).toBeLessThanOrEqual(12); expect(a.capped).toBeGreaterThan(0);
    for (const x of a.anchors) for (const o of a.observations) expect(a.content).toContain(`test_${x.key}_${o}_yes`);
  });
});

describe("deriveS5: negative tests first", () => {
  const ok = { deployed: true, credited: true, plainPaid: true, plainExcess: false, mech: true, reentered: true, drained: true };
  it("T-REENT@1c supports only when re-entry happened and the attacker drained more than it paid in", () => {
    expect(derive("T-REENT@1c", ok)).toMatchObject({ outcome: "supports", code: "oracle_fired" });
    expect(derive("T-REENT@1c", { ...ok, reentered: false })).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
    expect(derive("T-REENT@1c", { ...ok, drained: false })).toMatchObject({ outcome: "weakens" });
    expect(derive("T-REENT@1c", { ...ok, mech: false })).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(derive("T-REENT@1c", { ...ok, plainExcess: true })).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-REENT@1c", { ...ok, credited: false })).toMatchObject({ outcome: "inconclusive", code: "attack_not_executed" });
  });
  it("never supports with unverified tools, a run that differs, or a missing observation", () => {
    expect(derive("T-REENT@1c", ok, false)).toMatchObject({ outcome: "inconclusive", code: "tool_unverified" });
    expect(derive("T-REENT@1c", ok, true, { ...ok, drained: false })).toMatchObject({ outcome: "inconclusive", code: "non_deterministic" });
    expect(derive("T-REENT@1c", { ...ok, drained: null })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
    expect(derive("T-REENT@1c", { ...ok, deployed: false })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
  });
  it("T-TXORIGIN@1c: not privileged, honest phishing control, and support", () => {
    const t = { deployed: true, directRevert: true, deployerOk: true, phishOk: true, honestPhishOk: false };
    expect(derive("T-TXORIGIN@1c", t)).toMatchObject({ outcome: "supports" });
    expect(derive("T-TXORIGIN@1c", { ...t, directRevert: false })).toMatchObject({ outcome: "inconclusive", code: "not_privileged" });
    expect(derive("T-TXORIGIN@1c", { ...t, honestPhishOk: true })).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-TXORIGIN@1c", { ...t, phishOk: false })).toMatchObject({ outcome: "weakens" });
  });
  it("T-RAND@1c: a game everyone wins is the control, not an attack", () => {
    const r = { deployed: true, accepted: true, won: true, allWin: false };
    expect(derive("T-RAND@1c", r)).toMatchObject({ outcome: "supports" });
    expect(derive("T-RAND@1c", { ...r, allWin: true })).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-RAND@1c", { ...r, won: false })).toMatchObject({ outcome: "weakens" });
    expect(derive("T-RAND@1c", { ...r, accepted: false })).toMatchObject({ outcome: "inconclusive", code: "attack_not_executed" });
  });
  it("T-DELEGATE@1c: state already holding the attacker is the control", () => {
    const d = { deployed: true, preHas: false, mech: true, hijacked: true };
    expect(derive("T-DELEGATE@1c", d)).toMatchObject({ outcome: "supports" });
    expect(derive("T-DELEGATE@1c", { ...d, preHas: true })).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(derive("T-DELEGATE@1c", { ...d, mech: false })).toMatchObject({ outcome: "weakens" });
    expect(derive("T-DELEGATE@1c", { ...d, hijacked: false })).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
  });
  it("a version takes its strongest anchor outcome", () => {
    const x = (outcome: "supports" | "weakens" | "inconclusive", code: string) => ({ key: "k", anchor: "a", outcome, code, observations: {} });
    expect(versionOutcome([x("weakens", "b"), x("inconclusive", "a")])).toMatchObject({ outcome: "weakens", code: "b" });
    expect(versionOutcome([x("weakens", "b"), x("supports", "oracle_fired")])).toMatchObject({ outcome: "supports" });
    expect(versionOutcome([])).toMatchObject({ outcome: "inconclusive", code: "no_anchor" });
  });
});

describe("contractsIn", () => {
  it("lists concrete contracts, not abstract ones, interfaces, libraries or commented code", () => {
    const src = "pragma solidity ^0.4.24;\n// contract Fake {}\n/* contract AlsoFake {} */\ninterface I {}\nlibrary L {}\nabstract contract A {}\ncontract B is A {}\ncontract C{}";
    expect(contractsIn(src)).toEqual(["B", "C"]);
  });
});
