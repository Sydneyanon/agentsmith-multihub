import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../analysis/solidity/shared-model.js";
import { generateHypotheses, HYPOTHESIS_RULES_VERSION } from "./hypothesize.js";

const model = (body: string) => {
  const sources = [{ path: "T.sol", text: `pragma solidity ^0.8.0;\ncontract T {\n${body}\n}` }];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return buildSharedModel(sources, buildProtocolModel(sources), { snapshot: { repository: "x/y", commit_sha: "a".repeat(40), manifest_sha256: "b".repeat(64) } } as any).doc;
};
const GATE = `address public owner; mapping(address => bool) public approved; mapping(address => uint256) public balances; bool public paused;
  constructor() { owner = msg.sender; }
  function register() external { approved[msg.sender] = true; }
  function setPaused(bool p) external { require(msg.sender == owner); paused = p; }
  function sweep(address to) external { require(approved[msg.sender], "no"); payable(to).transfer(address(this).balance); }
  function deposit() external payable { require(!paused); balances[msg.sender] += msg.value; }`;

describe("the Brain's own hypotheses (brain-hypotheses/1)", () => {
  it("asks whether an open function unlocks a guarded one, from the model alone, with every field a hypothesis must carry", () => {
    const g = generateHypotheses(model(GATE));
    expect(g.version).toBe(HYPOTHESIS_RULES_VERSION);
    expect(g.hypotheses).toHaveLength(1);
    const h = g.hypotheses[0]!;
    expect(h.target).toEqual({ contract: "T", function: "T.sweep(address)", unlocked_by: "T.register()", variable: "T.approved" });
    expect(h.status).toBe("untested");
    expect(h.claim).toContain("T.register()");
    expect(h.mechanism).toHaveLength(3); expect(h.preconditions).toHaveLength(2);
    expect(h.alternative_explanations.length).toBeGreaterThanOrEqual(3); expect(h.disproved_by.length).toBeGreaterThanOrEqual(2);
    expect(h.supporting_evidence.map((e) => e.at[0]?.line_start)).toEqual([3, 5, 7]); // the variable, the open writer, the guard: real lines of the source
    expect(h.proposed_experiment).toMatchObject({ kind: "two_step_execution", runnable_here: false });
    expect(h.proposed_experiment.steps.join(" ")).toMatch(/Control: .* must revert/);
    // no number is invented anywhere
    expect(h.confidence.value).toBe("NOT CALIBRATED"); expect(h.prediction.probability).toBeNull();
    expect(h.expected_cost).toMatch(/^NOT ESTIMATED/); expect(h.expected_impact).toContain("NOT ASSESSED");
    expect(g.considered).toEqual({ variables: 4, openly_written: 2, with_authority_role: 1, guarded_functions_reading_one: 1 });
  });
  it("is deterministic", () => { expect(generateHypotheses(model(GATE))).toEqual(generateHypotheses(model(GATE))); });
  it("asks nothing when the writer is itself restricted, or when the openly written variable is only a ledger", () => {
    const guarded = generateHypotheses(model(GATE.replace("function register() external {", "function register() external { require(msg.sender == owner);")));
    expect(guarded.hypotheses).toHaveLength(0);
    const ledger = generateHypotheses(model(`mapping(address => uint256) public balances;
  function deposit() external payable { balances[msg.sender] += msg.value; }
  function withdraw(uint256 a) external { require(balances[msg.sender] >= a); balances[msg.sender] -= a; payable(msg.sender).transfer(a); }`));
    expect(ledger.hypotheses).toHaveLength(0);
  });
  it("asks about an owner anyone can replace", () => {
    const g = generateHypotheses(model(`address public owner;
  constructor() { owner = msg.sender; }
  function changeOwner(address n) external { owner = n; }
  function drain() external { require(msg.sender == owner); payable(msg.sender).transfer(address(this).balance); }`));
    expect(g.hypotheses.map((h) => [h.target.function, h.target.unlocked_by])).toEqual([["T.drain()", "T.changeOwner(address)"]]);
  });
});
