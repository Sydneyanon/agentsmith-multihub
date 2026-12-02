import { describe, expect, it } from "vitest";
import { ProgramIndex } from "../index.js";
import { buildProtocolModel } from "../protocol-model.js";
import { buildSharedModel } from "../shared-model.js";
import { computeChallenge, type StoredHypothesis } from "../pipeline.js";
import { CONDITION_VALIDATORS, conditionValidatorsFor, conditionValidatorVersion, runConditionValidator, type ConditionResult, type ModelInput } from "./index.js";

/**
 * Per validator: POSITIVE (the extra condition holds -> supports), NEGATIVE (decidably false -> weakens), UNDECIDABLE (-> abstains with
 * the reason), and the RE-DETECTION GUARD: the detector's own trigger is present but the extra condition is absent, which must NOT support.
 */
const FILE = "c.sol";
function setup(src: string): { ix: ProgramIndex; model: ModelInput } {
  const sources = [{ path: FILE, text: src }];
  const pm = buildProtocolModel(sources);
  const sm = buildSharedModel(sources, pm, { snapshot: { repository: "t/t", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) }, dependencies: null });
  return { ix: new ProgramIndex(sources), model: { sha256: sm.sha256, doc: sm.doc } };
}
const lineOf = (src: string, needle: string): number => { const i = src.split("\n").findIndex((l) => l.includes(needle)); if (i < 0) throw new Error(`no line with ${needle}`); return i + 1; };
function run(cls: string, src: string, contract: string, fn: string, lineNeedle?: string): ConditionResult {
  const { ix, model } = setup(src); const v = conditionValidatorsFor(cls); expect(v.length).toBe(1);
  return runConditionValidator(v[0]!, ix, model, { class: cls, contract, function: fn, file: FILE, line: lineNeedle ? lineOf(src, lineNeedle) : 1 });
}

describe("condition validator: strict-equality (forced-ether manipulability)", () => {
  const forced = `pragma solidity ^0.4.24;
contract T { address owner; uint public totalSupply;
  modifier onlyOwner { require(msg.sender == owner); _; }
  constructor() public { owner = msg.sender; }
  function buy() public payable { totalSupply += msg.value; }
  function migrate() public onlyOwner { assert(address(this).balance == totalSupply); selfdestruct(owner); }
}`;
  it("positive: an equality on the contract's own balance supports (an outsider can force ether in), wherever the caller check is", () => {
    const r = run("strict-equality", forced, "T", "migrate");
    expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/own ether balance/); expect(r.anchors).toEqual([`${FILE}:${lineOf(forced, "assert(address(this)")}`]);
  });
  it("negative: equalities against a boolean literal, an address identity and two bytes32 values weaken", () => {
    const src = `pragma solidity ^0.4.24;
contract T { mapping(bytes32 => bool) open; address owner;
  function f(bytes32 id, bytes32 root) public { require(open[id] == false); require(msg.sender == owner); bytes32 h = keccak256(abi.encodePacked(id)); require(h == root); open[id] = true; }
}`;
    const r = run("strict-equality", src, "T", "f"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/boolean literal/); expect(r.reason).toMatch(/identity/); expect(r.reason).toMatch(/fixed-size byte/);
  });
  it("undecidable: an integer from state compared with an argument abstains with the reason", () => {
    const src = `pragma solidity ^0.4.24;
contract T { uint total; function f(uint a, uint b) public { require(total == a + b); total = 0; } }`;
    const r = run("strict-equality", src, "T", "f"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/ordered quantity/);
  });
  it("re-detection guard: a strict equality the detector flags (a token balance) is present, but nothing an outsider can force: never supports", () => {
    const src = `pragma solidity ^0.4.24;
contract I { function balanceOf(address) public view returns (uint); }
contract T { I token; uint expected; function f() public { require(token.balanceOf(address(this)) == expected); expected = 0; } }`;
    const r = run("strict-equality", src, "T", "f"); expect(r.outcome).not.toBe("supports"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/token balance/);
  });
});

describe("condition validator: missing-zero-check (consequential sink)", () => {
  it("positive: the unchecked address becomes a role only its holder can rewrite (zero = role lost for good)", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address public owner;
  modifier onlyOwner { require(msg.sender == owner); _; }
  constructor() public { owner = msg.sender; }
  function transferOwnership(address newOwner) public onlyOwner { owner = newOwner; }
  function kill() public onlyOwner { selfdestruct(owner); }
}`;
    const r = run("missing-zero-check", src, "T", "", "function transferOwnership");
    expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/by-holder/); expect(r.reason).toMatch(/permanently/);
  });
  it("positive: the unchecked address is the destination of the contract's own funds", () => {
    const src = `pragma solidity ^0.4.24;
contract T { function payout(address to) public payable { to.transfer(address(this).balance); } }`;
    const r = run("missing-zero-check", src, "T", "payout"); expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/zero address/);
  });
  it("negative: the role can be set again by anyone (an open writer), so zero is not lasting", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address owner;
  modifier onlyOwner { require(msg.sender == owner); _; }
  constructor() public { owner = msg.sender; }
  function claim() public { owner = msg.sender; }
  function setOwner(address o) public onlyOwner { owner = o; }
  function f() public onlyOwner {}
}`;
    const r = run("missing-zero-check", src, "T", "setOwner"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/unguarded writer/);
  });
  it("negative: every address parameter is compared with zero", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address owner; function setOwner(address o) public { require(o != address(0)); owner = o; } }`;
    const r = run("missing-zero-check", src, "T", "setOwner"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/compared with zero/);
  });
  it("undecidable: the destination of the whole balance plus msg.value (a transfer that can only succeed when msg.value is zero)", () => {
    const src = `pragma solidity ^0.4.24;
contract T { function multiplicate(address adr) public payable { if (msg.value >= address(this).balance) { adr.transfer(address(this).balance + msg.value); } } }`;
    const r = run("missing-zero-check", src, "T", "multiplicate"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/can ever succeed/);
  });
  it("undecidable: the address is passed on to another call", () => {
    const src = `pragma solidity ^0.4.24;
contract T { function f(address a) public { g(a); } function g(address b) internal {} }`;
    const r = run("missing-zero-check", src, "T", "f"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/passed to g/);
  });
  it("re-detection guard: the address is stored unchecked (the detector's trigger) in a variable that is no role, no destination, no call target: never supports", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address public lastReferrer; function refer(address r) public { lastReferrer = r; } }`;
    const r = run("missing-zero-check", src, "T", "refer"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/not a privileged role/);
  });
  it("re-detection guard: an ether transfer of exactly the caller's own msg.value to the unchecked address is not a third-party consequence", () => {
    const src = `pragma solidity ^0.4.24;
contract T { function forward(address to) public payable { to.transfer(msg.value); } }`;
    const r = run("missing-zero-check", src, "T", "forward"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/own msg\.value/);
  });
});

describe("condition validator: divide-before-multiply (value path, varying operands)", () => {
  it("positive: a truncated quotient of state times an argument is sent as ether", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address owner; uint fees;
  function collect(uint pct) public { require(msg.sender == owner); uint amount = fees / 100 * pct; owner.transfer(amount); fees -= amount; }
}`;
    const r = run("divide-before-multiply", src, "T", "collect"); expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/ether amount/);
  });
  it("negative: the round-down idiom c * (x / c) is the intended result", () => {
    const src = `pragma solidity ^0.4.24;
contract T { uint price; function f(uint raw) public { price = 1000 * (raw / 1000); } }`;
    const r = run("divide-before-multiply", src, "T", "f"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/round-down idiom/);
  });
  it("negative: constants only", () => {
    const src = `pragma solidity ^0.4.24;
contract T { uint constant A = 7; uint x; function f() public { x = A / 2 * 3; } }`;
    const r = run("divide-before-multiply", src, "T", "f"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/constants only/);
  });
  it("undecidable: the product is returned to the caller", () => {
    const src = `pragma solidity ^0.4.24;
contract T { function f(uint a, uint b, uint c) public pure returns (uint) { return a / b * c; } }`;
    const r = run("divide-before-multiply", src, "T", "f"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/returned/);
  });
  it("re-detection guard: a multiplication of a quotient of varying values (the trigger) that reaches nothing of value: never supports", () => {
    const src = `pragma solidity ^0.4.24;
contract T { uint x; function f(uint a, uint b) public { uint unused = a / b * 3; x = a; } }`;
    const r = run("divide-before-multiply", src, "T", "f"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/reaches no state variable/);
  });
});

describe("condition validator: locked-ether (unprivileged depositor)", () => {
  it("positive: any caller can pay in, nothing can pay out", () => {
    const src = `pragma solidity ^0.4.24;
contract T { uint price; mapping(address => uint) paid; function buy() public payable { require(msg.value >= price); paid[msg.sender] += msg.value; } }`;
    const r = run("locked-ether", src, "T", "buy"); expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/accepts ether from any caller/);
  });
  it("negative: ether can leave (the detector's premise does not hold)", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address owner; function buy() public payable {} function sweep() public { require(msg.sender == owner); owner.transfer(address(this).balance); } }`;
    const r = run("locked-ether", src, "T", "buy"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/can leave/);
  });
  it("undecidable: a delegatecall could move ether", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address impl; function buy() public payable {} function run(bytes data) public { require(impl.delegatecall(data)); } }`;
    const r = run("locked-ether", src, "T", "buy"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/delegatecall/);
  });
  it("re-detection guard: payable and no way out (the trigger), but only the owner can pay in: never supports", () => {
    const src = `pragma solidity ^0.4.24;
contract T { address owner; constructor() public { owner = msg.sender; } function fund() public payable { require(msg.sender == owner); } }`;
    const r = run("locked-ether", src, "T", "fund"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/only a privileged caller/);
  });
});

describe("condition validator: uninitialized-state (default decides a reachable check)", () => {
  const src = `pragma solidity ^0.4.24;
contract T { mapping(address => bool) frozen; mapping(address => uint) bal; uint rate; uint public shown;
  function _move(address from, address to, uint v) internal { require(!frozen[from]); bal[from] -= v; bal[to] += v; }
  function transfer(address to, uint v) public { _move(msg.sender, to, v); }
  function quote(uint v) public { shown = v * rate; }
  function dead(address a) internal view returns (bool) { return frozen[a] ? true : false; }
}`;
  it("positive: a never-written mapping decides a require on a path an entry point reaches", () => {
    const r = run("uninitialized-state", src, "T", "_move"); expect(r.outcome).toBe("supports"); expect(r.reason).toMatch(/frozen is never written/); expect(r.reason).toMatch(/entry point T\.transfer/);
  });
  it("negative: the function is reachable from no entry point", () => {
    const r = run("uninitialized-state", src, "T", "dead"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/reachable from no entry point/);
  });
  it("negative: every state variable read is written somewhere (the premise does not hold)", () => {
    const s2 = `pragma solidity ^0.4.24;
contract T { address owner; function set() public { owner = msg.sender; } function f() public { require(msg.sender == owner); } }`;
    const r = run("uninitialized-state", s2, "T", "f"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/is written or initialised/);
  });
  it("re-detection guard: a never-written variable used (the trigger) only in arithmetic: abstains, never supports", () => {
    const r = run("uninitialized-state", src, "T", "quote"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/only used outside decisions/);
  });
});

describe("condition validator: reentrancy gas stipend (weakens or abstains, never supports)", () => {
  it("negative: only send/transfer to addresses: a re-entrant frame cannot write storage", () => {
    const src = `pragma solidity ^0.4.24;
contract T { mapping(address => uint) bal; function w() public { msg.sender.transfer(bal[msg.sender]); bal[msg.sender] = 0; } }`;
    const r = run("reentrancy", src, "T", "w"); expect(r.outcome).toBe("weakens"); expect(r.reason).toMatch(/2300-gas stipend/); expect(r.reason).toMatch(/Istanbul/);
  });
  it("undecidable: a low-level call forwards all gas (that is the reentrancy validator's question)", () => {
    const src = `pragma solidity ^0.4.24;
contract T { mapping(address => uint) bal; function w() public { require(msg.sender.call.value(bal[msg.sender])()); bal[msg.sender] = 0; } }`;
    const r = run("reentrancy", src, "T", "w"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/low-level/);
  });
  it("undecidable: a typed call to a token contract named transfer is not an ether transfer", () => {
    const src = `pragma solidity ^0.4.24;
contract Tok { function transfer(address to, uint v) public returns (bool); }
contract T { Tok token; mapping(address => uint) bal; function w() public { token.transfer(msg.sender, bal[msg.sender]); bal[msg.sender] = 0; } }`;
    const r = run("reentrancy", src, "T", "w"); expect(r.outcome).toBe("inconclusive"); expect(r.reason).toMatch(/external call/);
  });
  it("re-detection guard: state written after a full-gas call (the trigger) is never supported by this rule", () => {
    const src = `pragma solidity ^0.4.24;
contract T { mapping(address => uint) bal; function w() public { require(msg.sender.call.value(bal[msg.sender])()); bal[msg.sender] = 0; } }`;
    const r = run("reentrancy", src, "T", "w"); expect(r.outcome).not.toBe("supports");
    expect(CONDITION_VALIDATORS.find((v) => v.id === "condition-validator-reentrancy-gas-stipend")!.neverSupports).toBe(true);
  });
});

describe("condition validators in the challenge stage", () => {
  const src = `pragma solidity ^0.4.24;
contract T { address owner; uint public totalSupply; mapping(address => uint) bal;
  modifier onlyOwner { require(msg.sender == owner); _; }
  constructor() public { owner = msg.sender; }
  function migrate() public onlyOwner { assert(address(this).balance == totalSupply); selfdestruct(owner); }
  function w() public { msg.sender.transfer(bal[msg.sender]); bal[msg.sender] = 0; }
}`;
  const lead = (id: string, cls: string, fn: string, needle: string): StoredHypothesis => ({ id, spanIds: [`span-${id}`], producer: "slither@0.11.3",
    finding: { class: cls, contract: "T", function: fn, file: FILE, line: lineOf(src, needle), claim: "", rationale: "", requiredChecks: [], alternatives: [], spans: [], chain: [], assumptions: [], confidence: "low", detail: {} } as unknown as StoredHypothesis["finding"] });
  it("a class with no other evaluator gets its condition validator (not 'no-independent-validator'); reentrancy gets both validators", () => {
    const { model } = setup(src);
    const planned = computeChallenge([{ path: FILE, text: src }], [lead("h1", "strict-equality", "migrate", "function migrate"), lead("h2", "reentrancy", "w", "function w")], model);
    const se = planned.filter((p) => p.hypothesisId === "h1");
    expect(se.map((p) => p.evaluatorId)).toEqual(["condition-validator-strict-equality"]);
    expect(se[0]!.outcome).toBe("supports"); expect(se[0]!.spanIds).toEqual(["span-h1"]);
    expect(se[0]!.evaluatorVersion).toBe(conditionValidatorVersion(conditionValidatorsFor("strict-equality")[0]!));
    expect(se[0]!.rationale).toMatch(/Extra condition tested beyond the detector's trigger/);
    const re = planned.filter((p) => p.hypothesisId === "h2").map((p) => [p.evaluatorId, p.outcome]);
    expect(re).toContainEqual(["condition-validator-reentrancy-gas-stipend", "weakens"]);
    expect(re.map((x) => x[0])).toContain("reentrancy-execution-validator");
    // deterministic: the same inputs give the same records
    expect(computeChallenge([{ path: FILE, text: src }], [lead("h1", "strict-equality", "migrate", "function migrate")], model)).toEqual(computeChallenge([{ path: FILE, text: src }], [lead("h1", "strict-equality", "migrate", "function migrate")], model));
  });
  it("without the shared model every condition validator abstains and says why (it never guesses)", () => {
    const planned = computeChallenge([{ path: FILE, text: src }], [lead("h1", "strict-equality", "migrate", "function migrate")], null);
    expect(planned).toHaveLength(1); expect(planned[0]!.outcome).toBe("inconclusive"); expect(planned[0]!.rationale).toMatch(/shared protocol model was not provided/); expect(planned[0]!.spanIds).toEqual([]);
  });
  it("never writes contradicts", () => {
    const { model } = setup(src);
    const planned = computeChallenge([{ path: FILE, text: src }], [lead("h1", "strict-equality", "migrate", "function migrate"), lead("h2", "reentrancy", "w", "function w")], model);
    expect(planned.filter((p) => p.evaluatorId.startsWith("condition-validator-")).every((p) => p.outcome !== "contradicts")).toBe(true);
  });
});
