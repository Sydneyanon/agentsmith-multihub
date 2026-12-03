import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "./protocol-model.js";
import { buildSharedModel, SECTION_KEYS, SHARED_MODEL_SCHEMA } from "./shared-model.js";
import { buildStateConditions, callsOut, classifyCondition, CONDITION_RULES, STATE_CONDITIONS_SCHEMA } from "./state-conditions.js";
import { generateStateHypotheses } from "../../brain/hypothesize-state.js";

const SNAP = { repository: "x/y", commit_sha: "a".repeat(40), manifest_sha256: "b".repeat(64) };
const both = (body: string) => {
  const sources = [{ path: "T.sol", text: `pragma solidity ^0.8.0;\ncontract T {\n${body}\n}` }];
  const base = buildProtocolModel(sources); const v1 = buildSharedModel(sources, base, { snapshot: SNAP, dependencies: null });
  return { v1, x: buildStateConditions(sources, { sha256: v1.sha256, base_sha256: base.sha256 }, SNAP) };
};

describe("schema 2: state conditions", () => {
  it("is a separate document that names schema 1 by hash; schema 1 keeps its sections and schema", () => {
    const { v1, x } = both("bool public paused; function setPaused(bool p) external { paused = p; } function go() external { require(!paused); }");
    expect(v1.doc.schema).toBe(SHARED_MODEL_SCHEMA); expect(Object.keys(v1.doc.sections).sort()).toEqual([...SECTION_KEYS].sort());
    expect(x.doc.schema).toBe(STATE_CONDITIONS_SCHEMA); expect(x.doc.extends.sha256).toBe(v1.sha256);
    expect(x.sha256).toMatch(/^[0-9a-f]{64}$/); 
  });
  it("records each fact with its own epistemic label and a source line", () => {
    const { x } = both("bool public paused; function setPaused(bool p) external { paused = p; } function go() external { require(!paused, \"p\"); }");
    const c = x.doc.sections.state_conditions.conditions[0]!;
    expect(c).toMatchObject({ function: "T.go()", text: { value: "!paused", epistemic: "parsed" }, reads: { value: ["paused"], epistemic: "parsed" }, kind: { value: "pause", epistemic: "derived", rule: "C5-pause-name" } });
    expect(c.at[0]!.line_start).toBe(3);
    expect(x.doc.sections.state_conditions.writes).toMatchObject([{ function: "T.setPaused(bool)", caller_guarded: { value: false, epistemic: "derived" }, text: { epistemic: "parsed" } }]);
  });
  it("classifies by the fixed rules in order, and calls a condition that asks another contract unknown", () => {
    const k = (reads: string[], text: string, type = "bool", roles: string[] = []) => classifyCondition({ reads, text, assumed: null }, () => type, () => roles).value;
    expect(k(["<lock:nonReentrant>"], "nonReentrant")).toBe("reentrancy-lock");
    expect(k(["initialized"], "!initialized")).toBe("initialisation");
    expect(k(["deadline"], "block.timestamp < deadline", "uint256")).toBe("deadline");
    expect(k([], "now > 5")).toBe("time");
    expect(k(["paused"], "!paused")).toBe("pause");
    expect(k([], "msg.value > 0")).toBe("payment");
    expect(classifyCondition({ reads: ["oracle"], text: "IO(oracle).ok()", assumed: null }, () => "address", () => [])).toMatchObject({ value: "unresolved", epistemic: "unknown" });
    expect(k([], "x < 10")).toBe("input");
    expect(k(["bal"], "bal[msg.sender] >= a", "mapping(address => uint256)", ["ledger"])).toBe("accounting");
    expect(k(["banned"], "!banned[msg.sender]", "mapping(address => bool)")).toBe("per-account");
    expect(k(["phase"], "phase == 2", "uint8")).toBe("state");
    expect(callsOut("uint256(x) > keccak256(abi.encodePacked(y)).length")).toBe(false); expect(callsOut("abi.decode(d, (uint256)) > 0")).toBe(false); expect(callsOut("token.balanceOf(this) > 0")).toBe(true);
    expect(CONDITION_RULES.map((r) => r.rule)).toEqual(["C1-lock", "C2-initialised-flag", "C3-time-against-state", "C4-time-only", "C5-pause-name", "C6-msg-value", "C7-calls-out", "C8-arguments-only", "C9-ledger-or-aggregate", "C10-keyed-by-caller", "C11-other-state"]);
  });
  it("is deterministic", () => {
    const body = "uint public deadline; function extend(uint t) external { deadline = t; } function claim() external { require(block.timestamp >= deadline); }";
    expect(both(body).x.json).toBe(both(body).x.json);
  });
});

describe("rule H2 (brain-hypotheses-state/1)", () => {
  const h2 = (body: string) => { const { v1, x } = both(body); return generateStateHypotheses(v1.doc, x.doc, v1.sha256); };
  it("asks about an open writer of a deadline, an initialisation flag and a pause flag, with every field a hypothesis carries", () => {
    const g = h2("uint public deadline; function extend(uint t) external { deadline = t; } function claim() external { require(block.timestamp >= deadline); }");
    expect(g.hypotheses).toHaveLength(1); const h = g.hypotheses[0]!;
    expect(h).toMatchObject({ rule: "H2-open-writer-changes-condition", status: "untested", target: { function: "T.claim()", unlocked_by: "T.extend(uint)" }, condition: { kind: "deadline" }, confidence: { value: "NOT CALIBRATED" }, prediction: { probability: null } });
    expect(h.alternative_explanations[0]).toMatch(/^By design/); expect(h.disproved_by.length).toBe(2); expect(h.proposed_experiment.kind).toBe("state_sequence_execution");
    expect(h.expected_impact).toContain("NOT ASSESSED");
  });
  it("asks nothing for a guarded writer, a lock, an accounting check, a self-scoped entry, or a condition that calls out (counted as missing information)", () => {
    expect(h2("address owner; bool paused; function setPaused(bool p) external { require(msg.sender == owner); paused = p; } function go() external { require(!paused); }").hypotheses).toEqual([]);
    expect(h2("mapping(address => uint256) bal; function dep() external payable { bal[msg.sender] += msg.value; } function pay(address to) external { bal[to] += 1; } function w(uint a) external { require(bal[msg.sender] >= a); bal[msg.sender] -= a; }").hypotheses).toEqual([]);
    const self = h2("mapping(address => bool) optedOut; function optOut() external { optedOut[msg.sender] = true; } function act() external { require(!optedOut[msg.sender]); }");
    expect(self.hypotheses).toEqual([]); expect(self.not_generated.join(" ")).toMatch(/only the caller's own entry/);
    const out = h2("address o; function setO(address a) external { o = a; } function act() external { require(IO(o).ok()); }\n}\ninterface IO { function ok() external view returns (bool);");
    expect(out.hypotheses).toEqual([]); expect(out.considered.missing_information).toBe(1);
  });
  it("asks when someone else's entry can be set: a block list anyone can write", () => {
    const g = h2("mapping(address => bool) banned; function ban(address a) external { banned[a] = true; } function act() external { require(!banned[msg.sender]); }");
    expect(g.hypotheses.map((h) => [h.target.function, h.target.unlocked_by, h.condition.kind])).toEqual([["T.act()", "T.ban(address)", "per-account"]]);
  });
  it("refuses a schema 2 document that extends another schema 1 model", () => {
    const { v1, x } = both("bool paused; function s(bool p) external { paused = p; } function g() external { require(!paused); }");
    expect(generateStateHypotheses(v1.doc, x.doc, "f".repeat(64))).toMatchObject({ hypotheses: [], not_generated: [expect.stringContaining("another schema 1 model")] });
  });
});
