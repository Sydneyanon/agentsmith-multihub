/**
 * Qualification: a candidate and its incumbent answer the same labelled cases. The labels are the fixture author's, written before
 * the candidate existed (in each fixture's header or the earlier integration test). Synthetic, self-authored: qualification can
 * reject a candidate or let it proceed to a measurement on real code; it can never show that the candidate is better on real code.
 *
 * Each record also says, case by case, what the EXISTING engines flag on the same fixture (structural analyzer always; Slither when
 * a verified tools image is available, else "NOT RUN"), against what the candidate raises: overlap, candidate-only, engine-only or
 * neither. Descriptive only: it changes no verdict.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computeStructuralAnalysis } from "../../analysis/solidity/pipeline.js";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../analysis/solidity/shared-model.js";
import { buildStateConditions, STATE_CONDITIONS_BUILDER_2 } from "../../analysis/solidity/state-conditions.js";
import { runSlither } from "../../engine/tools/slither.js";
import type { VerifiedTools } from "../../engine/tools/tools-image.js";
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

export type Sources = Array<{ path: string; text: string }>;
export function questionsOf(sources: Sources, version: 1 | 2): string[] {
  const pm = buildProtocolModel(sources); const m = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
  const x = buildStateConditions(sources, { sha256: m.sha256, base_sha256: pm.sha256 }, SNAP, version === 2 ? { builder: STATE_CONDITIONS_BUILDER_2 } : {});
  const g = generateStateHypotheses(m.doc, x.doc, m.sha256, version === 2 ? { version: 2 } : {});
  return [...new Set(g.hypotheses.map((h) => `${short(h.target.function)} <- ${short(h.target.unlocked_by ?? "")}`))].sort();
}

// ------------------------------------------------------------------------------------------------------------ engine comparison
export type EngineVerdict = "overlap" | "candidate-only" | "engine-only" | "neither";
/** `NOT RUN` without a verified tools image; `abstained: ...` when the engine ran and produced no result for the fixture */
export type EngineFlags = string[] | string;
export interface CaseEngines { structural: string[]; slither: EngineFlags; candidate_functions: string[]; structural_vs_candidate: EngineVerdict; slither_vs_candidate: EngineVerdict | string }
export type EngineSummary = Record<EngineVerdict, number>;
export const NOT_RUN = "NOT RUN: no verified tools image";
/** `Contract.fn` for each side of each answer `A.g <- B.w` (the candidate's raised functions) */
export const functionsOfAnswers = (answers: readonly string[]): string[] => [...new Set(answers.flatMap((a) => a.split(" <- ").map((x) => short(x.trim()))).filter(Boolean))].sort();
export function compareEngine(candidate: readonly string[], engine: EngineFlags): EngineVerdict | string {
  if (typeof engine === "string") return engine;
  const hit = candidate.some((f) => engine.includes(f));
  return candidate.length && hit ? "overlap" : candidate.length ? "candidate-only" : engine.length ? "engine-only" : "neither";
}
/** Functions the structural analyzer raises a lead on (production targets only, the pipeline's own filter). */
export function structuralFlags(sources: Sources): string[] {
  return [...new Set(computeStructuralAnalysis(sources).findings.map((f) => `${f.contract}.${short(f.function)}`))].sort();
}
/** Functions Slither raises a lead on: a detection whose detector maps to a bug class (the pipeline's one mapping keeps only those). */
export async function slitherFlags(sources: Sources, image: VerifiedTools): Promise<EngineFlags> {
  const r = await runSlither({ files: sources.map((s) => ({ path: s.path, content: Buffer.from(s.text, "utf8") })), image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: 300_000 });
  if (!r.ok) return `abstained: ${r.failure.code}`;
  if ((r.compilations ?? []).some((c) => c.outcome !== "compiled")) return `abstained: ${(r.compilations ?? []).filter((c) => c.outcome !== "compiled").map((c) => c.outcome).join(", ")}`;
  return [...new Set(r.detections.filter((d) => d.bugClass !== null).flatMap((d) => d.elements.filter((e) => e.type === "function" && e.contract).map((e) => `${e.contract}.${short(e.name)}`)))].sort();
}
function summarise(cases: ReadonlyArray<{ engines: CaseEngines }>, key: "structural_vs_candidate" | "slither_vs_candidate"): EngineSummary | string {
  const out: EngineSummary = { overlap: 0, "candidate-only": 0, "engine-only": 0, neither: 0 };
  for (const c of cases) { const v = c.engines[key]; if (!(v in out)) return key === "slither_vs_candidate" && cases.every((x) => x.engines.slither === NOT_RUN) ? NOT_RUN : "incomplete: Slither abstained on at least one fixture"; out[v as EngineVerdict]++; }
  return out;
}

// ------------------------------------------------------------------------------------------------------------ records
export interface QualificationCase { fixture: string; label: SuiteCase["label"]; expect: string[]; incumbent: string[]; candidate: string[]; incumbent_pass: boolean; candidate_pass: boolean; engines: CaseEngines }
export interface QualificationRecord {
  suite: string; candidate: string; incumbent: string; label: string;
  cases: QualificationCase[];
  summary: { cases: number; incumbent_pass: number; candidate_pass: number; regressions: string[]; fixed: string[]; engines: { structural: EngineSummary | string; slither: EngineSummary | string } };
  verdict: "qualified-for-real-code-measurement" | "rejected";
  verdict_rule: string;
}
export const VERDICT_RULE = "every case answered as labelled, and no case the incumbent answers correctly is lost (a regression rejects the candidate)";
export const SYNTHETIC_LABEL = "SYNTHETIC, self-authored labels: can reject a candidate or let it proceed; never shows it is better on real code";

/** Builds the record from answers already computed per case; shared by every suite. */
export function recordOf(meta: { suite: string; candidate: string; incumbent: string }, rows: Array<Omit<QualificationCase, "incumbent_pass" | "candidate_pass">>): QualificationRecord {
  const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const cases = rows.map((r) => ({ ...r, incumbent_pass: same(r.incumbent, r.expect), candidate_pass: same(r.candidate, r.expect) }));
  const regressions = cases.filter((c) => c.incumbent_pass && !c.candidate_pass).map((c) => c.fixture);
  const fixed = cases.filter((c) => !c.incumbent_pass && c.candidate_pass).map((c) => c.fixture);
  const all = cases.every((c) => c.candidate_pass);
  return {
    ...meta, label: SYNTHETIC_LABEL, cases,
    summary: { cases: cases.length, incumbent_pass: cases.filter((c) => c.incumbent_pass).length, candidate_pass: cases.filter((c) => c.candidate_pass).length, regressions, fixed,
      engines: { structural: summarise(cases, "structural_vs_candidate"), slither: summarise(cases, "slither_vs_candidate") } },
    verdict: all && regressions.length === 0 ? "qualified-for-real-code-measurement" : "rejected",
    verdict_rule: VERDICT_RULE,
  };
}

export interface Answerers { incumbent: (s: Sources) => string[]; candidate: (s: Sources) => string[] }
export const H2_ANSWERERS: Answerers = { incumbent: (s) => questionsOf(s, 1), candidate: (s) => questionsOf(s, 2) };
export const sourcesOf = (root: string, suite: Suite, c: SuiteCase): Sources => [{ path: `contracts/${c.fixture.split("/").pop()}`, text: readFileSync(join(root, suite.fixtures_root, c.fixture), "utf8") }];

/**
 * Qualifies a suite. `answerers` defaults to the incumbent and candidate the suite names (H2/1 vs H2/2); tests pass others (a
 * deliberately bad candidate is rejected). Slither runs only with `image`; without it every Slither cell is NOT RUN.
 */
export async function qualifyWithEngines(root: string, suite: Suite, image: VerifiedTools | null, answerers: Answerers = H2_ANSWERERS): Promise<QualificationRecord> {
  const rows = [];
  for (const c of suite.cases) {
    const sources = sourcesOf(root, suite, c); const candidate = answerers.candidate(sources);
    const cf = functionsOfAnswers(candidate); const st = structuralFlags(sources); const sl = image ? await slitherFlags(sources, image) : NOT_RUN;
    rows.push({ fixture: c.fixture, label: c.label, expect: c.expect, incumbent: answerers.incumbent(sources), candidate,
      engines: { structural: st, slither: sl, candidate_functions: cf, structural_vs_candidate: compareEngine(cf, st) as EngineVerdict, slither_vs_candidate: compareEngine(cf, sl) } });
  }
  return recordOf({ suite: suite.id, candidate: suite.candidate, incumbent: suite.incumbent }, rows);
}
/** The same without Slither (synchronous): what forge.test.ts recomputes on every run. */
export function qualify(root: string, suite: Suite, answerers: Answerers = H2_ANSWERERS): QualificationRecord {
  const rows = suite.cases.map((c) => {
    const sources = sourcesOf(root, suite, c); const candidate = answerers.candidate(sources); const cf = functionsOfAnswers(candidate); const st = structuralFlags(sources);
    return { fixture: c.fixture, label: c.label, expect: c.expect, incumbent: answerers.incumbent(sources), candidate,
      engines: { structural: st, slither: NOT_RUN, candidate_functions: cf, structural_vs_candidate: compareEngine(cf, st) as EngineVerdict, slither_vs_candidate: NOT_RUN } };
  });
  return recordOf({ suite: suite.id, candidate: suite.candidate, incumbent: suite.incumbent }, rows);
}
/** A record with every Slither cell set to NOT RUN: how a run without tools compares with a committed record made with them. */
export function withoutSlither(r: QualificationRecord): QualificationRecord {
  return { ...r, cases: r.cases.map((c) => ({ ...c, engines: { ...c.engines, slither: NOT_RUN, slither_vs_candidate: NOT_RUN } })), summary: { ...r.summary, engines: { ...r.summary.engines, slither: NOT_RUN } } };
}
