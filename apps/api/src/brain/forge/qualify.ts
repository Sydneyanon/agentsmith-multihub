/**
 * Qualification: a candidate and its incumbent answer the same labelled cases. The labels are the fixture author's, written before
 * the candidate existed (in each fixture's header or the earlier integration test). Synthetic, self-authored: qualification can
 * reject a candidate or let it proceed to a measurement on real code; it can never show that the candidate is better on real code.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../analysis/solidity/shared-model.js";
import { buildStateConditions, STATE_CONDITIONS_BUILDER_2 } from "../../analysis/solidity/state-conditions.js";
import { generateStateHypotheses } from "../hypothesize-state.js";

export interface SuiteCase { fixture: string; label: "vulnerable" | "safe-twin" | "false-lead" | "missing-information" | "by-design"; expect: string[]; why: string }
export interface Suite { id: string; candidate: string; incumbent: string; fixtures_root: string; cases: SuiteCase[] }

/** Questions are compared by `Contract.guarded <- Contract.writer` names, parameters dropped. */
export const SUITES: readonly Suite[] = [{
  id: "S-H2-STATE", candidate: "brain-hypotheses-state/2 on state-conditions/2", incumbent: "brain-hypotheses-state/1 on state-conditions/1",
  fixtures_root: "apps/api/src/engine/reproduction/testing/brain",
  cases: [
    { fixture: "state/PauseOpen.sol", label: "vulnerable", expect: ["PauseOpen.claim <- PauseOpen.setPaused"], why: "anyone can pause" },
    { fixture: "state/PauseGuarded.sol", label: "safe-twin", expect: [], why: "owner-only setter" },
    { fixture: "state/InitAgain.sol", label: "vulnerable", expect: ["InitAgain.initialize <- InitAgain.reset"], why: "anyone can re-open initialisation" },
    { fixture: "state/StartByDesign.sol", label: "by-design", expect: ["StartByDesign.buy <- StartByDesign.start"], why: "a valid question whose answer is 'intended'" },
    { fixture: "state/OracleGate.sol", label: "missing-information", expect: [], why: "the condition calls out; counted, not asked" },
    { fixture: "state/PauseCtorArgs.sol", label: "vulnerable", expect: ["PauseCtorArgs.claim <- PauseCtorArgs.setPaused"], why: "same as PauseOpen with a constructor argument" },
    { fixture: "state2/MultiGateIndirect.sol", label: "false-lead", expect: [], why: "L1: the writer runs under an unresolved multisig gate" },
    { fixture: "state2/MultiGateOpen.sol", label: "vulnerable", expect: ["MultiGateOpen.spend <- MultiGateOpen.setLimit"], why: "L1 twin: no gate" },
    { fixture: "state2/InheritedLedgerLines.sol", label: "false-lead", expect: [], why: "L2: inherited ledger, accounting" },
    { fixture: "state2/InheritedLedger.sol", label: "false-lead", expect: [], why: "L2/L7: same, both writes on one line" },
    { fixture: "state2/InheritedPause.sol", label: "vulnerable", expect: ["Vault.claim <- Vault.setPaused"], why: "L2 twin: an inherited pause flag is still asked" },
  ],
}];

const SNAP = { repository: "synthetic/forge", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) };
const short = (fn: string) => fn.replace(/\(.*$/, "");

export function questionsOf(sources: Array<{ path: string; text: string }>, version: 1 | 2): string[] {
  const pm = buildProtocolModel(sources); const m = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
  const x = buildStateConditions(sources, { sha256: m.sha256, base_sha256: pm.sha256 }, SNAP, version === 2 ? { builder: STATE_CONDITIONS_BUILDER_2 } : {});
  const g = generateStateHypotheses(m.doc, x.doc, m.sha256, version === 2 ? { version: 2 } : {});
  return [...new Set(g.hypotheses.map((h) => `${short(h.target.function)} <- ${short(h.target.unlocked_by ?? "")}`))].sort();
}

export interface QualificationRecord {
  suite: string; candidate: string; incumbent: string; label: string;
  cases: Array<{ fixture: string; label: SuiteCase["label"]; expect: string[]; incumbent: string[]; candidate: string[]; incumbent_pass: boolean; candidate_pass: boolean }>;
  summary: { cases: number; incumbent_pass: number; candidate_pass: number; regressions: string[]; fixed: string[] };
  verdict: "qualified-for-real-code-measurement" | "rejected";
  verdict_rule: string;
}

export function qualify(root: string, suite: Suite): QualificationRecord {
  const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const cases = suite.cases.map((c) => {
    const sources = [{ path: `contracts/${c.fixture.split("/").pop()}`, text: readFileSync(join(root, suite.fixtures_root, c.fixture), "utf8") }];
    const inc = questionsOf(sources, 1), cand = questionsOf(sources, 2);
    return { fixture: c.fixture, label: c.label, expect: c.expect, incumbent: inc, candidate: cand, incumbent_pass: same(inc, c.expect), candidate_pass: same(cand, c.expect) };
  });
  const regressions = cases.filter((c) => c.incumbent_pass && !c.candidate_pass).map((c) => c.fixture);
  const fixed = cases.filter((c) => !c.incumbent_pass && c.candidate_pass).map((c) => c.fixture);
  const all = cases.every((c) => c.candidate_pass);
  return {
    suite: suite.id, candidate: suite.candidate, incumbent: suite.incumbent,
    label: "SYNTHETIC, self-authored labels: can reject a candidate or let it proceed; never shows it is better on real code",
    cases, summary: { cases: cases.length, incumbent_pass: cases.filter((c) => c.incumbent_pass).length, candidate_pass: cases.filter((c) => c.candidate_pass).length, regressions, fixed },
    verdict: all && regressions.length === 0 ? "qualified-for-real-code-measurement" : "rejected",
    verdict_rule: "every case answered as labelled, and no case the incumbent answers correctly is lost",
  };
}
