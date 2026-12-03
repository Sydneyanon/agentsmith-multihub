import { describe, expect, it } from "vitest";
import { abiEntryFor, authorTwoCall, deriveTwoCall, readObservations, TWO_CALL, TWO_CALL_RULE } from "./brain-two-call.js";
import { TEMPLATES } from "./registry.js";
import { cheatcodeViolations, type AbiEntry } from "./template-author.js";

const fn = (name: string, inputs: string[] = []): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability: "nonpayable" });
const ABI: AbiEntry[] = [fn("register"), fn("sweep", ["address"]), fn("set", ["uint256"]), fn("set", ["address"]), fn("blob", ["bytes"])];
const pair = (o: string, v: boolean) => [{ test: `T::test_${o}_yes()`, passed: v, reason: null }, { test: `T::test_${o}_no()`, passed: !v, reason: null }];
const obs = (d: boolean, g: boolean, f: boolean, a: boolean) => ({ deployed: d, guard_blocks_alone: g, first_call_succeeds: f, guarded_call_succeeds_after: a });

describe("two-call experiment (measurement only): pure parts", () => {
  it("is not a registered template and says so in what it writes", () => {
    expect(Object.keys(TEMPLATES)).not.toContain(TWO_CALL.id); expect(TWO_CALL.useAs).toBe("measurement");
    const a = authorTwoCall({ abi: ABI, bytecode: "6080", first: "G.register()", guarded: "G.sweep(address)" }); if (!a.ok) throw new Error(a.reason);
    expect(a).toMatchObject({ first: "register()", guarded: "sweep(address)" });
    expect(a.content).toContain("MEASUREMENT ONLY, never evidence"); expect(cheatcodeViolations(a.content)).toEqual([]);
    expect(a.content).toContain('abi.encodeWithSelector(bytes4(keccak256("sweep(address)")), who)');
    expect(a.content.indexOf("o.guard_blocks_alone")).toBeLessThan(a.content.indexOf("o.first_call_succeeds")); // the control runs first, on a snapshot
  });
  it("abstains instead of guessing: constructor arguments, an ambiguous or missing function, an argument outside the policy, no bytecode", () => {
    const a = (over: Partial<Parameters<typeof authorTwoCall>[0]>) => authorTwoCall({ abi: ABI, bytecode: "6080", first: "G.register()", guarded: "G.sweep(address)", ...over });
    expect(a({ abi: [...ABI, { type: "constructor", inputs: [{ type: "address" }] }] })).toMatchObject({ ok: false, reason: expect.stringContaining("constructor") });
    expect(a({ first: "G.set(uint256)" })).toMatchObject({ ok: false }); // two functions named set with one argument
    expect(a({ first: "G.missing()" })).toMatchObject({ ok: false });
    expect(a({ first: "G.blob(bytes)" })).toMatchObject({ ok: false, reason: expect.stringContaining("argument policy") });
    expect(a({ bytecode: "" })).toMatchObject({ ok: false });
    expect(abiEntryFor(ABI, "G.sweep(address)")?.name).toBe("sweep"); expect(abiEntryFor(ABI, "G.set(address)")).toBeNull();
  });
  it("derives each outcome by the rule fixed beforehand, and never reads a contradictory or missing observation", () => {
    expect(Object.keys(TWO_CALL_RULE).sort()).toEqual(["not_applicable", "not_supported", "supported"]);
    expect(deriveTwoCall(obs(false, false, false, false))).toEqual({ outcome: "abstained", code: "deploy_failed" });
    expect(deriveTwoCall(obs(true, false, true, true))).toEqual({ outcome: "not_applicable", code: "guarded_function_open_to_this_caller" }); // an open function is not an unlock
    expect(deriveTwoCall(obs(true, true, false, false))).toEqual({ outcome: "not_supported", code: "first_call_reverts" });
    expect(deriveTwoCall(obs(true, true, true, false))).toEqual({ outcome: "not_supported", code: "guarded_call_still_reverts" });
    expect(deriveTwoCall(obs(true, true, true, true))).toEqual({ outcome: "supported", code: "sequence_passes_the_guard" });
    const all = [...pair("deployed", true), ...pair("guard_blocks_alone", true), ...pair("first_call_succeeds", true), ...pair("guarded_call_succeeds_after", false)];
    expect(readObservations(all)).toEqual(obs(true, true, true, false));
    expect(readObservations(all.slice(1))).toBeNull(); // a missing half
    expect(readObservations(all.map((r) => ({ ...r, passed: true })))).toBeNull(); // yes and no both pass
  });
});
