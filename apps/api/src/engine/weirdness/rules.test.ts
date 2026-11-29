import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../analysis/solidity/shared-model.js";
import { RULES_SHA256, weirdnessQuestions } from "./rules.js";

/** Synthetic fixtures written for the rules (never a target of the preregistered run). */
const SNAP = { repository: "fixture/weirdness", commit_sha: "a".repeat(40), manifest_sha256: "b".repeat(64) };
function run(text: string, path = "src/F.sol") {
  const sources = [{ path, text }]; const pm = buildProtocolModel(sources);
  const sm = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
  return weirdnessQuestions({ sources, shared: sm.doc, sharedSha256: sm.sha256, base: pm.model });
}

describe("Weirdness v0 rules (synthetic fixtures)", () => {
  it("W1: a caller restriction present on comparable functions and missing on one", () => {
    const r = run(`pragma solidity ^0.8.20;
contract C { address owner; uint fee; uint cap;
  modifier onlyOwner() { require(msg.sender == owner); _; }
  function setFee(uint f) external onlyOwner { fee = f; }
  function setCap(uint c) external onlyOwner { cap = c; fee = 0; }
  function setFeeAlso(uint f) external { fee = f; }
}`);
    const w1 = r.questions.filter((q) => q.rule === "W1");
    expect(w1.map((q) => q.function)).toEqual(["setFeeAlso"]);
    expect(w1[0]!.strength).toBe("high"); expect(w1[0]!.challenge_as).toBe("access-control"); expect(w1[0]!.written).toEqual(["fee"]);
  });
  it("W1: user-keyed mapping writes alone do not make functions comparable", () => {
    const r = run(`pragma solidity ^0.8.20;
contract C { address owner; mapping(address => uint) bal;
  function deposit() external payable { bal[msg.sender] += msg.value; }
  function credit(address a, uint v) external { require(msg.sender == owner); bal[a] += v; }
}`);
    expect(r.questions.filter((q) => q.rule === "W1")).toEqual([]);
  });
  it("W3: an add bounded in one function and unbounded in another (pre-0.8)", () => {
    const r = run(`pragma solidity ^0.4.24;
contract C { uint total;
  function a(uint v) public { total += v; }
  function b(uint v) public { require(total + v >= total); total += v; }
}`);
    const w3 = r.questions.filter((q) => q.rule === "W3");
    expect(w3.map((q) => q.function)).toEqual(["a"]); expect(w3[0]!.strength).toBe("medium"); expect(w3[0]!.challenge_as).toBe("integer-overflow");
  });
  it("W3: checked arithmetic (>= 0.8) lowers the strength and drops the overflow challenge", () => {
    const r = run(`pragma solidity ^0.8.20;
contract C { uint total;
  function a(uint v) public { total += v; }
  function b(uint v) public { require(total + v <= 100); total += v; }
}`);
    const w3 = r.questions.filter((q) => q.rule === "W3");
    expect(w3[0]!.strength).toBe("low"); expect(w3[0]!.challenge_as).toBeNull();
  });
  it("W4: the only ignored send among checked sends; every-send-ignored raises nothing", () => {
    const r = run(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) r;
  function p1() public { uint v = r[msg.sender]; r[msg.sender] = 0; require(msg.sender.send(v)); }
  function p2() public { uint v = r[msg.sender]; r[msg.sender] = 0; if (!msg.sender.send(v)) revert(); }
  function p3() public { uint v = r[msg.sender]; r[msg.sender] = 0; msg.sender.send(v); }
}
contract D { function q1(address a) public { a.send(1); } function q2(address a) public { a.send(2); } }`);
    const w4 = r.questions.filter((q) => q.rule === "W4");
    expect(w4.map((q) => q.function_id)).toEqual(["C.p3()"]); expect(w4[0]!.strength).toBe("high"); expect(w4[0]!.comparison_scope).toBe("contract");
  });
  it("W4: .call.value()() and .call{value:}() are recognised; a checked call is not ignored", () => {
    const r = run(`pragma solidity ^0.4.24;
contract C { function a(address t) public { t.call.value(1)(); } function b(address t) public { require(t.call.value(1)()); } }`);
    expect(r.questions.filter((q) => q.rule === "W4").map((q) => q.function)).toEqual(["a"]);
  });
  it("W2: a path that updates a without the b its siblings always update with it", () => {
    const r = run(`pragma solidity ^0.8.20;
contract C { uint a; uint b;
  function x(uint v) external { a = v; b = v; }
  function y(uint v) external { a += v; b += v; }
  function z(uint v) external { a = v; }
}`);
    const w2 = r.questions.filter((q) => q.rule === "W2");
    expect(w2.map((q) => `${q.function}:${q.differs_in}`)).toEqual(["z:missing-write:b"]);
  });
  it("W5a: a withdraw that sends value and writes nothing", () => {
    const r = run(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) bal; function withdraw() public { msg.sender.transfer(bal[msg.sender]); } }`);
    expect(r.questions.filter((q) => q.rule === "W5a").map((q) => q.function)).toEqual(["withdraw"]);
  });
  it("W5b: the base of a _fixed twin that writes after the call; the fixed twin gets no question", () => {
    const r = run(`pragma solidity ^0.4.24;
contract C { mapping(address => uint) bal;
  function out() public {
    require(msg.sender.call.value(bal[msg.sender])());
    bal[msg.sender] = 0;
  }
  function out_fixed() public {
    uint v = bal[msg.sender];
    bal[msg.sender] = 0;
    require(msg.sender.call.value(v)());
  }
}`);
    const w5 = r.questions.filter((q) => q.rule === "W5b");
    expect(w5.map((q) => `${q.function}:${q.differs_in}`)).toEqual(["out:twin:out_fixed:effects_first"]);
  });
  it("is deterministic and carries the rules hash", () => {
    const t = `pragma solidity ^0.4.24;\ncontract C { uint t; function a(uint v) public { t += v; } function b(uint v) public { require(t + v >= t); t += v; } }`;
    expect(JSON.stringify(run(t))).toBe(JSON.stringify(run(t))); expect(run(t).rules_sha256).toBe(RULES_SHA256);
  });
});
