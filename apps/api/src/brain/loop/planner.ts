import { decideSlither, learn, type SlitherExperience } from "./selection-learning.js";
import { structuralTimeC1 } from "../../engine/candidates/structural-time-c1.js";
import { uncheckedTokenReturnC1 } from "../../engine/candidates/unchecked-token-return-c1.js";
import { selectSolc } from "../../engine/tools/solc-select.js";

/**
 * The Brain's investigation planner with loop memory (development path; the production Brain is unchanged). Before an investigation it
 * RETRIEVES stored records from loop memory (eval/loop/memory/*.json) and lets them change the plan; every change cites the record.
 * Without memory it plans exactly like today's Brain (the baseline), so the difference between the two plans is what was learned.
 *
 * What a record can do, and the limits on it:
 *  - slither-compile experience (EXP-0002): the LX-0002 learned policy decides when Slither is skipped.
 *  - policy lesson: the result of a graded comparison of Slither-selection policies (LX-0004). The planner uses the policy that the LATEST
 *    graded lesson names as best; a policy that lost is not used, and the plan says why.
 *  - candidate lesson: the result of a graded test of a candidate rule. The LATEST lesson about a candidate decides how it is used:
 *      pass  -> the candidate runs in SHADOW: its leads are labelled candidate, never findings, never counted, until the owner approves;
 *      fail / insufficient -> the candidate is NOT run, and the plan records the failure it learned from, so a failed rule is not reused
 *               silently. Reusing it needs a new experiment that names new evidence (validate.ts, rule 12).
 *    A lesson WITHOUT a verdict is NOT a pass: the candidate is not run. The one exception is the explicit legacy allow-list
 *    LEGACY_UNVERDICTED_PASS (EXP-0001 from LX-0001, written before verdicts were stored), read as a pass on its stated evidence.
 *    Any other verdict than "pass" (fail, insufficient, not_graded) also stops the candidate.
 * Nothing here promotes, and the active analyzer never calls a candidate.
 */
export interface CandidateLesson { blind_spot: string; candidate: string; candidate_state: string; claim_limit: string;
  /** the graded verdict this lesson records; absent on records written before verdicts were stored */ verdict?: "pass" | "fail" | "insufficient" | "not_graded";
  /** what the verdict was measured on */ evidence?: string; experiment?: string }
export interface PolicyLesson { experiment: string; verdict: "pass" | "fail" | "insufficient"; use: "R0" | "L1" | "L2"; pinned_solc: string[]; finding: string }
export interface MemoryRecord { id: string; kind: "slither-compile-experience" | "lesson" | "policy-lesson"; recorded_at: string | null; source: string; summary: string;
  records?: SlitherExperience[]; lesson?: CandidateLesson; policy?: PolicyLesson }
export interface PlanStep { engine: string; action: "run" | "skip" | "shadow"; reason: string; cites: string[] }
export interface ShadowLead { line: number; kind: string; candidate: string }
export interface Plan { file: string; steps: PlanStep[]; retrieved: string[]; shadow_leads: ShadowLead[];
  /** failed or insufficient lessons the plan respected (a candidate it did not run, a policy it did not use) */ avoided: Array<{ what: string; cites: string[]; why: string }> }

/** candidate rules the planner knows how to run in shadow, and the text that makes each relevant to a file */
const CANDIDATES: Record<string, { relevant: RegExp; run: (f: { path: string; text: string }) => ShadowLead[] }> = {
  "structural-time/c1": { relevant: /timestamp|\bnow\b/,
    run: (f) => structuralTimeC1([f]).findings.map((x) => ({ line: x.line, kind: x.kind, candidate: "structural-time/c1" })) },
  "unchecked-call/token-return/c1": { relevant: /\.\s*(transfer|transferFrom|approve)\s*\(/,
    run: (f) => uncheckedTokenReturnC1([f]).findings.map((x) => ({ line: x.line, kind: `unchecked-${x.method}`, candidate: "unchecked-call/token-return/c1" })) },
};
export const SHADOW_CANDIDATES = Object.keys(CANDIDATES);

/**
 * Lessons stored before verdicts existed, read as a pass (by id AND source, so a new record cannot borrow the exemption). Every one of
 * them is in eval/loop/memory today; no other lesson without a verdict is a pass.
 */
export const LEGACY_UNVERDICTED_PASS: ReadonlySet<string> = new Set(["EXP-0001|LX-0001"]);
/** the verdict a lesson stands for: its own, else "pass" only on the legacy allow-list, else "no_verdict" (never a pass) */
export function lessonVerdict(m: MemoryRecord): string {
  const v = m.lesson?.verdict;
  if (typeof v === "string" && v) return v;
  return LEGACY_UNVERDICTED_PASS.has(`${m.id}|${m.source}`) ? "pass" : "no_verdict";
}

/** a record without a recorded_at (null or not a string) sorts as the oldest: it never overrides a dated record */
const when = (m: MemoryRecord) => (typeof m.recorded_at === "string" ? m.recorded_at : "");
const latest = <T extends MemoryRecord>(xs: readonly T[]): T | undefined => [...xs].sort((a, b) => when(a).localeCompare(when(b)) || a.id.localeCompare(b.id)).at(-1);

export function planInvestigation(file: { path: string; text: string }, memory: readonly MemoryRecord[]): Plan {
  const retrieved = new Set<string>(); const avoided: Plan["avoided"] = [];
  const steps: PlanStep[] = [{ engine: "structural", action: "run", reason: "active analyzer", cites: [] }];

  // ---- Slither: the latest graded policy lesson, else the learned experience table, else the baseline
  const exp = memory.filter((m) => m.kind === "slither-compile-experience");
  const policy = latest(memory.filter((m) => m.kind === "policy-lesson" && m.policy));
  if (policy) {
    retrieved.add(policy.id); exp.forEach((m) => retrieved.add(m.id));
    const p = policy.policy!;
    const r0 = selectSolc(file.text, p.pinned_solc).ok ? "run" : "skip";
    const l1 = exp.length && decideSlither(learn(exp.flatMap((m) => m.records ?? [])), file.text).decision === "abstain" ? "skip" : "run";
    const action = p.use === "R0" ? r0 : p.use === "L1" ? l1 : r0 === "skip" || l1 === "skip" ? "skip" : "run";
    const cites = p.use === "R0" ? [policy.id] : [policy.id, ...exp.map((m) => m.id)];
    steps.push({ engine: "slither", action, cites,
      reason: `${policy.id} (${p.experiment}, ${p.verdict}): use ${p.use}. ${p.finding}${action === "skip" ? (p.use === "R0" ? "; no pinned compiler satisfies this pragma" : "; skipped by that policy") : ""}` });
    if (p.use !== "L1" && exp.length) avoided.push({ what: "brain-select/slither-compile/c1 alone (LX-0002)", cites: [policy.id], why: `${p.experiment}: ${p.finding}` });
  } else {
    const table = learn(exp.flatMap((m) => m.records ?? []));
    const d = decideSlither(table, file.text);
    if (exp.length) exp.forEach((m) => retrieved.add(m.id));
    steps.push(d.decision === "abstain" ? { engine: "slither", action: "skip", reason: d.reason, cites: exp.map((m) => m.id) }
      : { engine: "slither", action: "run", reason: exp.length ? d.reason : "baseline: Slither runs on every Solidity file", cites: exp.length ? exp.map((m) => m.id) : [] });
  }

  // ---- candidates: the latest lesson about each one decides shadow or not
  let shadow: ShadowLead[] = [];
  for (const id of SHADOW_CANDIDATES) {
    const lessons = memory.filter((m) => m.kind === "lesson" && m.lesson?.candidate === id);
    const l = latest(lessons); if (!l || !CANDIDATES[id]!.relevant.test(file.text)) continue;
    lessons.forEach((m) => retrieved.add(m.id));
    const verdict = lessonVerdict(l);
    if (verdict !== "pass") {
      steps.push({ engine: id, action: "skip", cites: lessons.map((m) => m.id),
        reason: `memory ${l.id}: ${l.lesson!.experiment ?? l.source} ${verdict}${l.lesson!.evidence ? ` on ${l.lesson!.evidence}` : ""}; not run (${l.lesson!.claim_limit})` });
      avoided.push({ what: id, cites: lessons.map((m) => m.id), why: `${l.lesson!.experiment ?? l.source} ${verdict}` });
      continue;
    }
    const leads = CANDIDATES[id]!.run(file);
    shadow = [...shadow, ...leads];
    steps.push({ engine: id, action: "shadow", cites: [l.id],
      reason: `memory ${l.id}: ${l.lesson!.blind_spot}; candidate ${l.lesson!.candidate_state}; leads are labelled candidate and not counted (${l.lesson!.claim_limit})` });
  }
  return { file: file.path, steps, retrieved: [...retrieved], shadow_leads: shadow, avoided };
}
