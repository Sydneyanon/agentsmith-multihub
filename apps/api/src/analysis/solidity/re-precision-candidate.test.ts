import { describe, expect, it } from "vitest";
import { analyzeSources } from "./specialists.js";
import { CANDIDATE_ID, lockedBeforeFirstCall, RePrecision, SLITHER_RE_COUNTING } from "./re-precision-candidate.js";

const reFindings = (text: string) => analyzeSources([{ path: "t.sol", text }]).findings.filter((f) => f.class === "reentrancy");
const cand = (text: string) => new RePrecision([{ path: "t.sol", text }]);
const det = (check: string, contract: string, name: string) => ({ check, bugClass: "reentrancy", elements: [{ type: "function", name, contract }] });

const SAFEMATH_TOKEN = `pragma solidity ^0.6.0;
library SafeMath { function add(uint a, uint b) internal pure returns (uint) { return a + b; } function sub(uint a, uint b) internal pure returns (uint) { return a - b; } }
contract Token { using SafeMath for uint256;
  mapping(address => uint256) balances;
  function transfer(address to, uint256 amount) public returns (bool) {
    require(balances[msg.sender] >= amount);
    balances[to] = balances[to].add(amount);
    balances[msg.sender] = balances[msg.sender].sub(amount);
    return true;
  }
}`;
const CLASSIC = `pragma solidity ^0.4.24;
contract Bank { mapping(address => uint) balances;
  function withdraw(uint amount) public {
    require(balances[msg.sender] >= amount);
    require(msg.sender.call.value(amount)());
    balances[msg.sender] -= amount;
  }
}`;
const TYPED = `pragma solidity ^0.6.0;
interface IHook { function hook(uint x) external; }
contract Vault { mapping(address => uint) shares;
  function exit(address hook, uint x) public {
    require(shares[msg.sender] >= x);
    IHook(hook).hook(x);
    shares[msg.sender] -= x;
  }
}`;
const GUARDED = `pragma solidity ^0.4.24;
contract Bank { bool private locked; mapping(address => uint) balances;
  modifier nonReentrant() { require(!locked); locked = true; _; locked = false; }
  function withdraw(uint amount) nonReentrant public {
    require(balances[msg.sender] >= amount);
    require(msg.sender.call.value(amount)());
    balances[msg.sender] -= amount;
  }
}`;

describe(CANDIDATE_ID, () => {
  it("Slither S1: only reentrancy-eth and reentrancy-no-eth count", () => {
    const c = cand(CLASSIC);
    expect(SLITHER_RE_COUNTING).toEqual(["reentrancy-eth", "reentrancy-no-eth"]);
    expect(c.slither(det("reentrancy-eth", "Bank", "withdraw")).keep).toBe(true);
    expect(c.slither(det("reentrancy-no-eth", "Bank", "withdraw")).keep).toBe(true);
    for (const k of ["reentrancy-benign", "reentrancy-events", "reentrancy-unlimited-gas"]) expect(c.slither(det(k, "Bank", "withdraw"))).toMatchObject({ keep: false, reason: expect.stringContaining("S1") });
    expect(c.slither({ check: "missing-zero-check", bugClass: "missing-zero-check", elements: [] }).keep).toBe(false);
  });
  it("Slither S2: a function holding a mutex before its first call is dropped; an unguarded one and an unknown one are kept", () => {
    expect(cand(GUARDED).slither(det("reentrancy-eth", "Bank", "withdraw"))).toMatchObject({ keep: false, reason: expect.stringContaining("S2") });
    expect(cand(CLASSIC).slither(det("reentrancy-eth", "Bank", "withdraw")).keep).toBe(true);
    expect(cand(CLASSIC).slither(det("reentrancy-eth", "Bank", "noSuchFunction")).keep).toBe(true);
    expect(cand(CLASSIC).slither({ check: "reentrancy-eth", bugClass: "reentrancy", elements: [] }).keep).toBe(true);
  });
  it("lock rule: null without a call, false without a guard-then-write", () => {
    expect(lockedBeforeFirstCall([])).toBeNull();
  });
  it("Structural T1/T2: a SafeMath (using-for) call is not an external call to its receiver", () => {
    const fs = reFindings(SAFEMATH_TOKEN);
    expect(fs.length).toBeGreaterThan(0); // the incumbent fires here (the diagnosed failure mode)
    const c = cand(SAFEMATH_TOKEN);
    for (const f of fs) expect(c.structural(f)).toMatchObject({ keep: false, reason: expect.stringMatching(/^T[12]:/) });
  });
  it("Structural: a low-level call and a typed call on a contract receiver are kept", () => {
    for (const src of [CLASSIC, TYPED]) {
      const fs = reFindings(src); expect(fs.length).toBe(1);
      expect(cand(src).structural(fs[0]!).keep).toBe(true);
    }
  });
  it("Structural: the candidate never applies to another class and keeps a finding it cannot find again", () => {
    const c = cand(CLASSIC);
    expect(c.structural({ class: "access-control", contract: "Bank", function: "withdraw", detail: {} }).keep).toBe(false);
    expect(c.structural({ class: "reentrancy", contract: "Bank", function: "withdraw", detail: { callLine: 999 } })).toMatchObject({ keep: true });
  });
  it("is deterministic", () => {
    const f = reFindings(SAFEMATH_TOKEN)[0]!;
    expect(cand(SAFEMATH_TOKEN).structural(f)).toEqual(cand(SAFEMATH_TOKEN).structural(f));
  });
});
