import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../analysis/solidity/shared-model.js";
import { weirdnessQuestions, type Rule } from "./rules.js";

/**
 * The noise controls of Weirdness v0 (its thresholds and exclusions), which the mutation spec `scripts/mutations/weirdness-rules.json`
 * found untested (2026-12-02): every one of them could be removed without a failing test. These are boundary and negative cases on
 * synthetic fixtures (never a target of the preregistered run). The rules themselves are unchanged (preregistered at 552f4d5).
 */
const SNAP = { repository: "fixture/weirdness", commit_sha: "a".repeat(40), manifest_sha256: "b".repeat(64) };
function q(text: string, rule: Rule) {
  const sources = [{ path: "src/F.sol", text }]; const pm = buildProtocolModel(sources);
  const sm = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
  return weirdnessQuestions({ sources, shared: sm.doc, sharedSha256: sm.sha256, base: pm.model }).questions.filter((x) => x.rule === rule);
}

describe("Weirdness v0 noise controls (thresholds and exclusions)", () => {
  it("W1: no question when too few comparable functions carry the guard (ratio below 0.66)", () => {
    expect(q(`pragma solidity ^0.8.20;
contract C { address owner; uint fee;
  modifier onlyOwner() { require(msg.sender == owner); _; }
  function setFee(uint f) external onlyOwner { fee = f; }
  function setFeeB(uint f) external { fee = f + 1; }
  function setFeeC(uint f) external { fee = f + 2; }
  function setFeeD(uint f) external { fee = f + 3; }
}`, "W1")).toEqual([]);
  });

  it("W1: no question about a guard every comparable function, including this one, already has", () => {
    expect(q(`pragma solidity ^0.8.20;
contract C { address owner; uint fee; uint cap;
  modifier onlyOwner() { require(msg.sender == owner); _; }
  function setFee(uint f) external onlyOwner { fee = f; }
  function setCap(uint c) external onlyOwner { cap = c; fee = 0; }
  function setFeeAlso(uint f) external onlyOwner { fee = f; }
}`, "W1")).toEqual([]);
  });

  it("W1: one comparable function sharing the write gives medium strength, not high", () => {
    const w1 = q(`pragma solidity ^0.8.20;
contract C { address owner; uint fee;
  modifier onlyOwner() { require(msg.sender == owner); _; }
  function setFee(uint f) external onlyOwner { fee = f; }
  function setFeeAlso(uint f) external { fee = f; }
}`, "W1");
    expect(w1.map((x) => x.function)).toEqual(["setFeeAlso"]);
    expect(w1[0]!.strength).toBe("medium");
  });

  it("W2: no question when only one other function writes the pair (fewer than 2 co-writers)", () => {
    expect(q(`pragma solidity ^0.8.20;
contract C { uint a; uint b;
  function x(uint v) external { a = v; b = v; }
  function z(uint v) external { a = v; }
}`, "W2")).toEqual([]);
  });

  it("W3: no question when no site on the variable is bounded", () => {
    expect(q(`pragma solidity ^0.4.24;
contract C { uint total;
  function a(uint v) public { total += v; }
  function b(uint v) public { total += v * 2; }
}`, "W3")).toEqual([]);
  });

  it("W5a: no question for a payout that also records the state change", () => {
    expect(q(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) bal;
  function withdraw() public { uint v = bal[msg.sender]; bal[msg.sender] = 0; msg.sender.transfer(v); }
}`, "W5a")).toEqual([]);
  });

  it("W4: checked sends are never questioned, even when most of their comparison set is checked", () => {
    const w4 = q(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) r;
  function p1() public { uint v = r[msg.sender]; r[msg.sender] = 0; require(msg.sender.send(v)); }
  function p2() public { uint v = r[msg.sender]; r[msg.sender] = 0; require(msg.sender.send(v)); }
  function p3() public { uint v = r[msg.sender]; r[msg.sender] = 0; if (!msg.sender.send(v)) revert(); }
  function p4() public { uint v = r[msg.sender]; r[msg.sender] = 0; msg.sender.send(v); }
}`, "W4");
    expect(w4.map((x) => x.function_id)).toEqual(["C.p4()"]);
  });

  it("W5b: call-shaped aspects are not compared when one twin makes no value call", () => {
    const w5 = q(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) bal;
  function out() public { uint v = bal[msg.sender]; bal[msg.sender] = 0; msg.sender.transfer(v); }
  function out_safe() public { uint v = bal[msg.sender]; bal[msg.sender] = 0; require(msg.sender.send(v)); }
}`, "W5b");
    expect(w5.filter((x) => /checked_calls|effects_first/.test(x.differs_in))).toEqual([]);
  });
});
