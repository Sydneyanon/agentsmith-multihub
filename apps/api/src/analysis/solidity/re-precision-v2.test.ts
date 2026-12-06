import { describe, expect, it } from "vitest";
import { analyzeSources } from "./specialists.js";
import { RePrecisionV2, KNOWN_GUARDS, setAndReset } from "./re-precision-v2.js";

const det = (check: string, contract: string, name: string) => ({ check, bugClass: "reentrancy", elements: [{ type: "function", name, contract }] });
const cand = (text: string) => new RePrecisionV2([{ path: "t.sol", text }]);
const MUTEX = `pragma solidity ^0.4.24;
contract Bank { bool private busy; mapping(address => uint) balances;
  modifier guarded() { require(!busy); busy = true; _; busy = false; }
  function withdraw(uint amount) guarded public { require(msg.sender.call.value(amount)()); balances[msg.sender] -= amount; }
}`;
const INITIALIZER = `pragma solidity ^0.4.24;
contract Pool { bool private done; mapping(address => uint) balances;
  modifier once() { require(!done); done = true; _; }
  function setup(address a) once public { require(a.call()); balances[a] = 1; }
}`;
const INIT_NAMED = `pragma solidity ^0.4.24;
contract Pool { bool private initializing; mapping(address => uint) balances;
  modifier initializer() { require(!initializing); initializing = true; _; initializing = false; }
  function initialize(address a) initializer public { require(a.call()); balances[a] = 1; }
}`;
const NAMED = `pragma solidity ^0.4.24;
contract Pair { mapping(address => uint) balances; uint unlocked = 1;
  modifier lock() { _; }
  function swap(address to, uint x) lock public { require(to.call.value(x)()); balances[to] -= x; }
}`;
const PLAIN = `pragma solidity ^0.4.24;
contract Bank { mapping(address => uint) balances;
  function withdraw(uint amount) public { require(balances[msg.sender] >= amount); require(msg.sender.call.value(amount)()); balances[msg.sender] -= amount; }
}`;

describe("re-precision/2 arms", () => {
  it("s1 keeps only reentrancy-eth and reentrancy-no-eth and ignores locks", () => {
    expect(cand(MUTEX).slither("s1", det("reentrancy-eth", "Bank", "withdraw")).keep).toBe(true);
    expect(cand(MUTEX).slither("s1", det("reentrancy-events", "Bank", "withdraw")).keep).toBe(false);
  });
  it("S2-fixed: a set-and-reset mutex is a guard", () => {
    expect(cand(MUTEX).slither("s1s2", det("reentrancy-eth", "Bank", "withdraw"))).toMatchObject({ keep: false, reason: expect.stringContaining("busy set before and reset after") });
  });
  it("S2-fixed: a one-time flag (set, never reset) is NOT a guard", () => {
    expect(cand(INITIALIZER).slither("s1s2", det("reentrancy-no-eth", "Pool", "setup")).keep).toBe(true);
  });
  it("S2-fixed: a variable named like an initializer flag never counts, even when reset", () => {
    expect(cand(INIT_NAMED).slither("s1s2", det("reentrancy-no-eth", "Pool", "initialize")).keep).toBe(true);
  });
  it("S2-fixed: a known guard modifier name counts; an unguarded or unknown function is kept", () => {
    expect(KNOWN_GUARDS).toContain("lock");
    expect(cand(NAMED).slither("s1s2", det("reentrancy-eth", "Pair", "swap"))).toMatchObject({ keep: false, reason: expect.stringContaining("modifier lock") });
    expect(cand(PLAIN).slither("s1s2", det("reentrancy-eth", "Bank", "withdraw")).keep).toBe(true);
    expect(cand(PLAIN).slither("s1s2", det("reentrancy-eth", "Bank", "nope")).keep).toBe(true);
    expect(setAndReset([])).toBeNull();
  });
  it("arm t is v1's Structural T rule", () => {
    const f = analyzeSources([{ path: "t.sol", text: PLAIN }]).findings.filter((x) => x.class === "reentrancy");
    expect(f.length).toBe(1); expect(cand(PLAIN).structural(f[0]!).keep).toBe(true);
  });
});
