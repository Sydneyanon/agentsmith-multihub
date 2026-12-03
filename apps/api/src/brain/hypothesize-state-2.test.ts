import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../analysis/solidity/shared-model.js";
import { buildStateConditions, STATE_CONDITIONS_BUILDER_2 } from "../analysis/solidity/state-conditions.js";
import { generateStateHypotheses, STATE_RULES_VERSION_2 } from "./hypothesize-state.js";

const SNAP = { repository: "synthetic/conditions", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) };
const R = "apps/api/src/engine/reproduction/testing/brain";
const run = (file: string) => {
  const sources = [{ path: `contracts/${file.split("/").pop()}`, text: readFileSync(`${R}/${file}`, "utf8") }];
  const pm = buildProtocolModel(sources); const m = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
  const x1 = buildStateConditions(sources, { sha256: m.sha256, base_sha256: pm.sha256 }, SNAP);
  const x2 = buildStateConditions(sources, { sha256: m.sha256, base_sha256: pm.sha256 }, SNAP, { builder: STATE_CONDITIONS_BUILDER_2 });
  const q = (g: ReturnType<typeof generateStateHypotheses>) => g.hypotheses.map((h) => `${h.target.function} <- ${h.target.unlocked_by}`).sort();
  const h1 = generateStateHypotheses(m.doc, x1.doc, m.sha256), h2 = generateStateHypotheses(m.doc, x2.doc, m.sha256, { version: 2 });
  return { x2, h1, h2, v1: q(h1), v2: q(h2) };
};

// Expectations copied from each fixture's header, written before the version 2 code existed.
describe("brain-hypotheses-state/2 on state-conditions/2: lessons L1 and L2, synthetic twins", () => {
  it("L1: a writer gated through an unresolved call is unknown, not open; its open twin is still asked", () => {
    const g = run("state2/MultiGateIndirect.sol");
    expect(g.v1).toEqual(["MultiGateIndirect.spend(uint256) <- MultiGateIndirect.setLimit(uint256)"]); // the measured defect, reproduced
    expect(g.v2).toEqual([]);
    expect(g.x2.doc.sections.state_conditions.writes.find((w) => w.variable === "limit" && /setLimit/.test(w.function))?.caller_guarded)
      .toEqual({ value: null, epistemic: "unknown", rule: "body-gated-by-unresolved-call" });
    expect(g.h2.considered.missing_information).toBeGreaterThanOrEqual(1);
    expect(g.h2.not_generated.join("\n")).toMatch(/setLimit.*gate through a call the model does not resolve/);
    const open = run("state2/MultiGateOpen.sol");
    expect(open.v1).toEqual(["MultiGateOpen.spend(uint256) <- MultiGateOpen.setLimit(uint256)"]);
    expect(open.v2).toEqual(open.v1);
  });
  it("L2: an inherited ledger is accounting; an inherited pause flag is still asked", () => {
    // FAILED EXPECTATION (kept): InheritedLedger.sol was expected to make v1 ask Token.transferFrom <- Token.transfer. It did not:
    // both writes to balances in transfer() sit on one line, builder v1 keeps one write per (variable, line), the one it kept is keyed
    // by the caller, and the pair was skipped as self-scoped. Right answer, wrong reason: lesson L7, fixed in builder v2.
    const same = run("state2/InheritedLedger.sol");
    expect(same.v1).toEqual([]); expect(same.v2).toEqual([]);
    expect(same.x2.doc.sections.state_conditions.writes.filter((w) => w.function.startsWith("Token.transfer(") && w.variable === "balances").map((w) => w.keyed_by_caller.value).sort()).toEqual([false, true]);
    const l = run("state2/InheritedLedgerLines.sol");
    expect(l.v1).toContain("Token.transferFrom(address,address,uint256) <- Token.transfer(address,uint256)"); // the measured defect, reproduced
    expect(l.v2).toEqual([]);
    expect(l.x2.doc.sections.state_conditions.conditions.find((c) => c.function.startsWith("Token.transferFrom"))?.reads_declared_in?.value).toMatchObject({ balances: "BaseToken" });
    const p = run("state2/InheritedPause.sol");
    expect(p.v1).toEqual(["Vault.claim() <- Vault.setPaused(bool)"]);
    expect(p.v2).toEqual(p.v1);
  });
  it("asks the same questions as version 1 wherever neither lesson applies", () => {
    for (const f of ["InitAgain", "OracleGate", "PauseCtorArgs", "PauseGuarded", "PauseOpen", "StartByDesign"]) {
      const g = run(`state/${f}.sol`); expect(g.v2, f).toEqual(g.v1); expect(g.h2.version).toBe(STATE_RULES_VERSION_2);
    }
  });
  it("refuses version 1 conditions", () => {
    const sources = [{ path: "contracts/P.sol", text: readFileSync(`${R}/state/PauseOpen.sol`, "utf8") }];
    const pm = buildProtocolModel(sources); const m = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
    const x1 = buildStateConditions(sources, { sha256: m.sha256, base_sha256: pm.sha256 }, SNAP);
    expect(generateStateHypotheses(m.doc, x1.doc, m.sha256, { version: 2 })).toMatchObject({ hypotheses: [], not_generated: [expect.stringContaining("reads builder state-conditions/2 only")] });
  });
});
