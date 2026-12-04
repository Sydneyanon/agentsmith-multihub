import { describe, expect, it } from "vitest";
import { authorUcCandidate, CANDIDATE_UC_SEND_2 } from "./candidate-uc-send-2.js";
import { TEMPLATES } from "./registry.js";
import { authorTest, cheatcodeViolations, type AbiEntry } from "./template-author.js";

const fn = (name: string, inputs: string[], mut = "nonpayable"): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability: mut });
const input = (abi: AbiEntry[], anchor = "withdraw", cls = "unchecked-call") => ({ anchor: { file: "U.sol", contract: "U", function: anchor }, cls, artefact: { abi, bytecode: "60806040", compiler: "solc 0.4.26" } });

describe("candidate T-UC-SEND@2 (measurement only): pure parts", () => {
  it("is not a registered template", () => {
    expect(Object.keys(TEMPLATES)).not.toContain(CANDIDATE_UC_SEND_2.id); expect(CANDIDATE_UC_SEND_2.useAs).toBe("measurement");
  });
  it("adds nothing where the frozen template already applies (not_applicable)", () => {
    const abi = [fn("deposit", [], "payable"), fn("withdraw", [])];
    expect(authorTest(input(abi)).ok).toBe(true);
    expect(authorUcCandidate(input(abi))).toMatchObject({ ok: false, code: "not_applicable" });
  });
  it("covers unchecked-call only", () => {
    expect(authorUcCandidate(input([fn("withdraw", ["address"])], "withdraw", "reentrancy"))).toMatchObject({ ok: false, code: "not_applicable" });
  });
  it("authors a parameterised anchor through the frozen author, rewriting only the call data, with the caller as the address argument", () => {
    const abi = [fn("deposit", [], "payable"), fn("withdraw", ["address", "uint256"])];
    const r = authorUcCandidate(input(abi)); if (!r.ok) throw new Error(r.reason);
    expect(r.anchorSignature).toBe("withdraw(address,uint256)"); expect(r.changed).toEqual(["anchor_inputs"]);
    expect(r.content).toMatch(/CANDIDATE/); expect(r.content).toMatch(/_anchorFor\(address who\)/);
    expect(r.content).toMatch(/withdraw\(address,uint256\)"\)\), who, uint256\(1\)\)/);
    expect(r.content).not.toMatch(/_anchor\(\)/);
    expect(cheatcodeViolations(r.content)).toEqual([]);
  });
  it("uses a payable credit function with covered inputs, called for the attacker and the honest user", () => {
    const abi = [fn("add", ["address"], "payable"), fn("withdraw", [])];
    const r = authorUcCandidate(input(abi)); if (!r.ok) throw new Error(r.reason);
    expect(r.creditSignatures).toEqual(["add(address)"]); expect(r.changed).toEqual(["credit_with_inputs"]);
    expect(r.content).toMatch(/_creditFor0\(address\(r\)\)/); expect(r.content).toMatch(/_creditFor0\(HONEST\)/);
  });
  it("abstains on a type outside the argument policy, an overloaded anchor and a missing anchor", () => {
    expect(authorUcCandidate(input([fn("deposit", [], "payable"), fn("withdraw", ["bytes"])]))).toMatchObject({ ok: false, code: "unsupported_parameter" });
    expect(authorUcCandidate(input([fn("deposit", [], "payable"), fn("withdraw", ["uint256"]), fn("withdraw", [])]))).toMatchObject({ ok: false, code: "unsupported_by_model" });
    expect(authorUcCandidate(input([fn("deposit", [], "payable")]))).toMatchObject({ ok: false, code: "unsupported_by_model" });
  });
  it("keeps the frozen author's refusals (constructor parameters)", () => {
    const abi: AbiEntry[] = [{ type: "constructor", inputs: [{ type: "address" }] }, fn("deposit", [], "payable"), fn("withdraw", ["address"])];
    expect(authorUcCandidate(input(abi))).toMatchObject({ ok: false, code: "unsupported_by_model" });
  });
});
