import { describe, expect, it } from "vitest";
import { keccak256 } from "../enforcement/abi.js";
import { callArgument, constructorArgument, CTOR_ADDRESS, libraryMarkers, planLinking, placeholders, REACH_POLICY, REACH_POLICY_STRING, resolveCall, targetCode } from "./brain-reach.js";
import { authorStateSequence } from "./brain-state-sequence.js";
import { authorStateSequence2, deriveStateSequence2, readStateObservations2, STATE_SEQUENCE_2 } from "./brain-state-sequence-2.js";
import { authorTwoCall2, deriveTwoCall2, TWO_CALL_2 } from "./brain-two-call-2.js";
import { ACTORS, TEMPLATES } from "./registry.js";
import { cheatcodeViolations, type AbiEntry } from "./template-author.js";

const fn = (name: string, inputs: string[] = [], stateMutability = "nonpayable"): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability });
const hashed = (key: string) => `__$${keccak256(key).slice(0, 34)}$__`;
const legacy = (key: string) => `__${key.slice(0, 36)}`.padEnd(40, "_");

describe("experiment reach @2 (measurement only): policies fixed before any run", () => {
  it("is two new experiment versions, not templates, and records its policy", () => {
    for (const x of [STATE_SEQUENCE_2, TWO_CALL_2]) { expect(Object.keys(TEMPLATES)).not.toContain(x.id); expect(x.useAs).toBe("measurement"); expect(x.policy).toBe(REACH_POLICY_STRING); }
    expect(STATE_SEQUENCE_2.id).toBe("X-STATE-SEQUENCE@2-experiment"); expect(TWO_CALL_2.id).toBe("X-TWO-CALL@2-experiment");
    expect(Object.keys(REACH_POLICY)).toEqual(["libraries", "constructor", "calls", "writer"]);
  });
  it("argument policies: calls add bytes empty and string \"x\"; the constructor address is fresh and none of the actors", () => {
    expect(callArgument("bytes")).toBe('bytes("")'); expect(callArgument("string")).toBe('string("x")'); expect(callArgument("address")).toBe("who");
    expect(callArgument("uint256[]")).toBeNull(); expect(callArgument("tuple")).toBeNull();
    expect(Object.values(ACTORS).map((a) => BigInt(a))).not.toContain(BigInt(CTOR_ADDRESS));
    expect(constructorArgument("address")).toBe(`address(uint160(${CTOR_ADDRESS}))`);
    expect(constructorArgument("uint8")).toBe("uint8(1)"); expect(constructorArgument("int256")).toBe("int256(1)"); expect(constructorArgument("bool")).toBe("true");
    expect(constructorArgument("bytes2")).toBe('bytes2(hex"0101")'); expect(constructorArgument("string")).toBe('string("x")'); expect(constructorArgument("bytes")).toBe('bytes("")');
    expect(constructorArgument("uint256[]")).toBe("new uint256[](0)"); expect(constructorArgument("address[]")).toBe("new address[](0)"); expect(constructorArgument("string[]")).toBe("new string[](0)");
    for (const t of ["address[2]", "uint256[][]", "tuple", "tuple[]", "function"]) expect(constructorArgument(t)).toBeNull();
  });
  it("fallback and receive writers follow the fixed rule; the guarded function must be named; everything else abstains with its own code", () => {
    const fb = (payable: boolean): AbiEntry => ({ type: "fallback", stateMutability: payable ? "payable" : "nonpayable" });
    const rc: AbiEntry = { type: "receive", stateMutability: "payable" };
    expect(resolveCall([fn("claim"), fb(false), rc], "C.fallback()", "writer", true)).toMatchObject({ ok: true, call: { kind: "fallback", calldata: "ffffffff", value_wei: 0 } });
    expect(resolveCall([fn("claim"), fb(true)], "C.fallback", "writer", true)).toMatchObject({ ok: true, call: { kind: "fallback", calldata: "", value_wei: 1, expr: 'hex""' } });
    expect(resolveCall([fn("claim"), { type: "fallback", payable: true }], "C.fallback()", "writer", true)).toMatchObject({ ok: true, call: { value_wei: 1 } }); // solc 0.4.15 ABI: `payable` only
    expect(resolveCall([fn("claim"), rc], "C.receive()", "writer", true)).toMatchObject({ ok: true, call: { kind: "receive", calldata: "", value_wei: 1 } });
    expect(resolveCall([fn("claim")], "C.fallback()", "writer", true)).toMatchObject({ ok: false, code: "fallback_absent" });
    expect(resolveCall([fn("claim"), fb(true)], "C.receive()", "writer", true)).toMatchObject({ ok: false, code: "receive_absent" });
    expect(resolveCall([fn("claim"), fb(true)], "C.fallback()", "guarded", false)).toMatchObject({ ok: false, code: "guarded_not_single_function" });
    expect(resolveCall([fn("fallback", ["uint256"])], "C.fallback(uint256)", "writer", true)).toMatchObject({ ok: true, call: { kind: "function", sig: "fallback(uint256)" } }); // a 0.4 function NAMED fallback wins
    expect(resolveCall([fn("set", ["uint256[]"])], "C.set(uint256[])", "writer", true)).toMatchObject({ ok: false, code: "argument_unsupported" });
    expect(resolveCall([fn("set", ["bytes", "string"])], "C.set(bytes,string)", "writer", true)).toMatchObject({ ok: true, call: { expr: 'abi.encodeWithSelector(bytes4(keccak256("set(bytes,string)")), bytes(""), string("x"))' } });
  });
});

describe("experiment reach @2: library linking plan (pure)", () => {
  const L = "a.sol:L", M = "a.sol:M";
  it("resolves the 0.5+ and the 0.4 placeholder forms, zeroes them and records byte offsets", () => {
    for (const ph of [hashed(L), legacy(L)]) {
      const p = targetCode(`6080${ph}00`, { [L]: { bin: "60aa" }, "a.sol:T": { bin: "6080" } });
      expect(p).toEqual({ ok: true, code: `6080${"0".repeat(40)}00`, links: [{ offset: 2, lib: 0 }], libraries: [{ key: L, code: "60aa", links: [] }] });
    }
    expect(targetCode("6080", undefined)).toEqual({ ok: true, code: "6080", links: [], libraries: [] });
  });
  it("deploys a library a library links first (dependency order), and the same library once", () => {
    const p = planLinking(`${hashed(M)}${hashed(L)}${hashed(M)}`, { [L]: { bin: "61" }, [M]: { bin: `62${hashed(L)}` } });
    expect(p).toMatchObject({ ok: true, links: [{ offset: 0, lib: 1 }, { offset: 20, lib: 0 }, { offset: 40, lib: 1 }],
      libraries: [{ key: L, code: "61", links: [] }, { key: M, code: `62${"0".repeat(40)}`, links: [{ offset: 1, lib: 0 }] }] });
  });
  it("abstains with its own code: no bytecode, unresolved, ambiguous, cyclic, code-less, misaligned", () => {
    expect(targetCode("", {})).toMatchObject({ ok: false, code: "no_creation_bytecode" });
    expect(targetCode(`60${hashed(L)}`, undefined)).toMatchObject({ ok: false, code: "library_unresolved" });
    expect(planLinking(`60${hashed(L)}`, { "b.sol:L": { bin: "60" } })).toMatchObject({ ok: false, code: "library_unresolved" });
    const long = "contracts/a-very-long-directory-name/x"; // two keys that agree on their first 36 characters: the 0.4 form cannot tell them apart
    expect(planLinking(`60${legacy(`${long}1.sol:L`)}`, { [`${long}1.sol:L`]: { bin: "60" }, [`${long}2.sol:L`]: { bin: "60" } })).toMatchObject({ ok: false, code: "library_ambiguous" });
    expect(planLinking(`60${hashed(L)}`, { [L]: { bin: `61${hashed(M)}` }, [M]: { bin: `62${hashed(L)}` } })).toMatchObject({ ok: false, code: "library_link_cycle" });
    expect(planLinking(`60${hashed(L)}`, { [L]: { bin: "" } })).toMatchObject({ ok: false, code: "library_no_bytecode" });
    // AMENDMENT 1: an ambiguous 0.4 placeholder is resolved by the marker solc wrote at the same offset in a second, full-name-linked build
    const k1 = `${long}1.sol:L`, k2 = `${long}2.sol:L`, m = libraryMarkers([k1, k2]);
    expect(m.args[0]).toBe("--libraries"); expect(m.args[1]).toBe(`${k1}:0x${"0".repeat(32)}c0de0001,${k2}:0x${"0".repeat(32)}c0de0002`);
    const contracts = { [k1]: { bin: "61" }, [k2]: { bin: "62" } }; const bin = `60${legacy(k1)}`;
    expect(planLinking(bin, contracts, { target: "t.sol:T", bins: { "t.sol:T": `60${"0".repeat(32)}c0de0002` }, markers: m.markers })).toMatchObject({ ok: true, libraries: [{ key: k2 }] });
    expect(planLinking(bin, contracts, { target: "t.sol:T", bins: { "t.sol:T": `60${"0".repeat(32)}c0de0009` }, markers: m.markers })).toMatchObject({ ok: false, code: "library_ambiguous" }); // unknown marker
    expect(planLinking(bin, contracts, { target: "t.sol:T", bins: { "t.sol:T": `6060${"0".repeat(32)}c0de0002` }, markers: m.markers })).toMatchObject({ ok: false, code: "library_ambiguous" }); // other length
    expect(placeholders(`6${hashed(L)}0`)).toBeNull(); expect(planLinking(`6${hashed(L)}0`, { [L]: { bin: "60" } })).toMatchObject({ ok: false, code: "link_placeholder_misaligned" });
  });
});

describe("experiment reach @2: authored harnesses (pure)", () => {
  const L = "c/P.sol:PauseLib";
  const abi: AbiEntry[] = [{ type: "constructor", inputs: [{ type: "address" }, { type: "string" }, { type: "uint256[]" }] }, fn("setPaused", ["bool"]), fn("claim", ["string"]), { type: "fallback", stateMutability: "nonpayable" }];
  it("@1 is unchanged: it still abstains on a linked bytecode and on constructor arguments", () => {
    expect(authorStateSequence({ abi: [fn("setPaused", ["bool"]), fn("claim")], bytecode: `60${hashed(L)}`, writer: "P.setPaused(bool)", guarded: "P.claim()" })).toEqual({ ok: false, code: "unsupported_by_model", reason: "no creation bytecode" });
  });
  it("links in memory, passes the constructor arguments, records them, and uses only allowed cheatcodes", () => {
    const a = authorStateSequence2({ abi, bytecode: `6080${hashed(L)}`, contracts: { [L]: { bin: "60aa" } }, writer: "P.setPaused(bool)", guarded: "P.claim(string)" }); if (!a.ok) throw new Error(a.reason);
    expect(a).toMatchObject({ writer: { kind: "function", signature: "setPaused(bool)", calldata: null, value_wei: 0 }, guarded: "claim(string)", libraries: [L],
      constructor_arguments: [`address(uint160(${CTOR_ADDRESS}))`, 'string("x")', "new uint256[](0)"] });
    expect(cheatcodeViolations(a.content)).toEqual([]); expect(a.content).toContain("MEASUREMENT ONLY, never evidence");
    expect(a.content).toContain(`bytes internal constant LIB_0 = hex"60aa"; // ${L}`); expect(a.content).toContain("_link(c, 2, L[0]);");
    expect(a.content).toContain(`bytes.concat(CODE, abi.encode(address(uint160(${CTOR_ADDRESS})), string("x"), new uint256[](0)))`);
    expect(a.content.indexOf("o.alone_b = _try(B, t)")).toBeLessThan(a.content.indexOf("o.first_call_succeeds"));
    const f = authorStateSequence2({ abi, bytecode: "6080", writer: "P.fallback()", guarded: "P.claim(string)" }); if (!f.ok) throw new Error(f.reason);
    expect(f.writer).toEqual({ kind: "fallback", signature: "fallback()", calldata: "0x", value_wei: 0 });
    const t = authorTwoCall2({ abi, bytecode: `6080${hashed(L)}`, contracts: { [L]: { bin: "60aa" } }, first: "P.fallback()", guarded: "P.claim(string)" }); if (!t.ok) throw new Error(t.reason);
    expect(cheatcodeViolations(t.content)).toEqual([]); expect(t.first).toMatchObject({ kind: "fallback" }); expect(t.libraries).toEqual([L]);
  });
  it("abstains on a constructor argument outside the policy, before anything runs", () => {
    expect(authorStateSequence2({ abi: [{ type: "constructor", inputs: [{ type: "address[2]" }] }, fn("s"), fn("g")], bytecode: "6080", writer: "P.s()", guarded: "P.g()" })).toMatchObject({ ok: false, code: "constructor_argument_unsupported" });
  });
  it("derives @1's outcome after the @2-only library abstention", () => {
    const o = { libraries_deployed: true, deployed: true, alone_a: true, alone_b: true, first_call_succeeds: true, after_a: false, after_b: false };
    expect(deriveStateSequence2(o)).toMatchObject({ outcome: "supported", code: "availability_locked" });
    expect(deriveStateSequence2({ ...o, libraries_deployed: false, deployed: false })).toMatchObject({ outcome: "abstained", code: "library_deploy_failed" });
    expect(deriveStateSequence2({ ...o, deployed: false })).toMatchObject({ outcome: "abstained", code: "deploy_failed" });
    expect(deriveTwoCall2({ libraries_deployed: false, deployed: false, guard_blocks_alone: false, first_call_succeeds: false, guarded_call_succeeds_after: false })).toEqual({ outcome: "abstained", code: "library_deploy_failed" });
    expect(deriveTwoCall2({ libraries_deployed: true, deployed: true, guard_blocks_alone: true, first_call_succeeds: true, guarded_call_succeeds_after: true })).toEqual({ outcome: "supported", code: "sequence_passes_the_guard" });
    const pair = (k: string, v: boolean) => [{ test: `S::test_${k}_yes()`, passed: v, reason: null }, { test: `S::test_${k}_no()`, passed: !v, reason: null }];
    expect(readStateObservations2(Object.entries(o).flatMap(([k, v]) => pair(k, v)))).toEqual(o);
  });
});
