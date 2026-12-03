/**
 * The Forge: the Brain's loop for building better ways to investigate.
 *
 *   study (loops, engine records) -> weaknesses -> proposals (cite lessons) -> candidates -> qualification -> measurement on real
 *   code -> promotion REQUEST -> owner + independent review + blind measurement -> promotion (outside this code)
 *
 * Everything here is derived from committed records, by fixed rules, and pure. Nothing here can promote a candidate, change a
 * budget, a permission or an approval, or run anything. A lesson's status and a candidate's stage are computed from evidence,
 * never stored as claims.
 */
import { DEV_BASELINE, DEV_BASELINE_KEY } from "../../engine-evaluation/dev-baseline.generated.js";
import { CANDIDATES, LOOPS, PROMOTIONS, promotionValid, type Candidate, type Loop } from "./candidates.js";
import { LESSONS, type Lesson } from "./lessons.js";
import { REACH_QUALIFICATIONS } from "./qualification-reach.generated.js";
import { QUALIFICATIONS } from "./qualification.generated.js";
import type { QualificationRecord } from "./qualify.js";
import { allPass, type CheckResult } from "./selection.js";

/** Every committed qualification record: the static suites (`npm run brain:forge`) and the real-forge reach suite (`npm run brain:forge:reach`). */
export const ALL_QUALIFICATIONS: readonly QualificationRecord[] = [...QUALIFICATIONS, ...REACH_QUALIFICATIONS];

export const FORGE_VERSION = "brain-forge/1";

export interface Weakness { id: string; kind: Lesson["cause"]; statement: string; metric: { name: string; value: string }; evidence: string[]; lessons: string[] }

type J = Record<string, any>;
/** Fixed weakness rules over committed records (W1 to W4). Thresholds were set here, before the map was first computed. */
export function weaknesses(): Weakness[] {
  const out: Weakness[] = []; const base = DEV_BASELINE as unknown as J;
  // W1 blind spot: a documented item no producing engine located
  for (const k of (base.union?.by_neither ?? []) as string[]) {
    const item = DEV_BASELINE_KEY.find((x) => x.id === k);
    out.push({ id: `W-BLIND-${k}`, kind: "blind-spot", statement: `No engine located ${k}${item ? ` (${item.contract}.${item.function}, ${item.class})` : ""}.`,
      metric: { name: "producers locating it", value: "0 of 2" }, evidence: ["eval/dev/engine-baseline-nssc-1/result.json"], lessons: [] });
  }
  // W2 reach: an executor that abstains on at least half of at least 10 attempts
  const execs = (base.executors ?? {}) as Record<string, J>;
  for (const [name, e] of Object.entries(execs)) if (e.attempts >= 10 && e.abstained / e.attempts >= 0.5)
    out.push({ id: `W-REACH-${name.toUpperCase()}`, kind: "experiment-reach", statement: `${name} abstained on ${e.abstained} of ${e.attempts} attempts.`,
      metric: { name: "abstention", value: `${e.abstained}/${e.attempts}` }, evidence: ["eval/dev/engine-baseline-nssc-1/result.json"], lessons: [] });
  for (const l of LOOPS) if ((l.metrics.experiments_run ?? 0) >= 10 && (l.metrics.abstained ?? 0) / l.metrics.experiments_run! >= 0.5)
    out.push({ id: `W-REACH-${l.id}`, kind: "experiment-reach", statement: `${l.candidate}: the experiment abstained on ${l.metrics.abstained} of ${l.metrics.experiments_run} runs (${l.id}).`,
      metric: { name: "abstention", value: `${l.metrics.abstained}/${l.metrics.experiments_run}` }, evidence: [l.record], lessons: LESSONS.filter((x) => x.loop === l.id && x.cause === "experiment-reach").map((x) => x.id) });
  // W3 overlap: a Brain rule whose questions are mostly engine-raised (Brain-only share below one quarter)
  for (const l of LOOPS) if (l.metrics.questions && l.metrics.brain_only !== null && l.metrics.brain_only / l.metrics.questions < 0.25)
    out.push({ id: `W-OVERLAP-${l.id}`, kind: "overlap", statement: `${l.candidate}: ${l.metrics.brain_only} of ${l.metrics.questions} questions were not already raised by an engine (${l.id}).`,
      metric: { name: "Brain-only share", value: `${l.metrics.brain_only}/${l.metrics.questions}` }, evidence: [l.record], lessons: LESSONS.filter((x) => x.loop === l.id && x.cause === "overlap").map((x) => x.id) });
  // W4 model defects: every lesson of that cause not yet shown to have helped on real code
  for (const l of LESSONS) if (l.cause === "model-defect" && lessonStatus(l).status !== "helped")
    out.push({ id: `W-MODEL-${l.id}`, kind: "model-defect", statement: l.observed, metric: { name: "lesson status", value: lessonStatus(l).status }, evidence: l.evidence, lessons: [l.id] });
  return out;
}

export interface Proposal { id: string; rule: string; addresses: string[]; lessons: string[]; idea: string; preregistration_draft: { fixtures: string; comparison: string; pass_rule: string; real_code: string } }
/** Fixed proposal rules (PR1 to PR4): each weakness kind has one kind of answer, and every proposal cites what it acts on. */
export function proposals(ws: Weakness[] = weaknesses()): Proposal[] {
  const by = (k: Weakness["kind"]) => ws.filter((w) => w.kind === k);
  const out: Proposal[] = [];
  const model = by("model-defect");
  if (model.length) out.push({ id: "P-MODEL-DEFECT", rule: "PR1", addresses: model.map((w) => w.id), lessons: [...new Set(model.flatMap((w) => w.lessons))],
    idea: "A new model-builder and rule version that fixes each defect, the old version pinned byte-identical.",
    preregistration_draft: { fixtures: "for each defect: a fixture that reproduces it under the old version and a twin where the question is right", comparison: "incumbent and candidate on the same labelled suite", pass_rule: "all cases as labelled, no regression", real_code: "a repository not yet seen, preregistered; the lesson's check metric decides 'helped'" } });
  const reach = by("experiment-reach");
  if (reach.length) out.push({ id: "P-REACH", rule: "PR2", addresses: reach.map((w) => w.id), lessons: [...new Set(reach.flatMap((w) => w.lessons))],
    idea: "Extend the executor at its largest abstention cause first (library linking, constructor arguments, writer kinds, argument types).",
    preregistration_draft: { fixtures: "a vulnerable fixture and a guarded twin for each new capability", comparison: "the old experiment version on the same fixtures: abstains; the new: decides", pass_rule: "vulnerable supported, twin not supported, no new false support", real_code: "abstention rate by cause on an unseen repository" } });
  for (const w of by("blind-spot")) out.push({ id: `P-BLIND-${w.id.replace("W-BLIND-", "")}`, rule: "PR3", addresses: [w.id], lessons: w.lessons,
    idea: `A specialist candidate for the mechanism no engine located (${w.statement})`,
    preregistration_draft: { fixtures: "the mechanism, its fixed version, and a look-alike that is safe", comparison: "every existing producer on the same fixtures", pass_rule: "fires on the mechanism, not on the fix or the look-alike", real_code: "unseen repositories only: the item that exposed the blind spot is seen and cannot grade it" } });
  const overlap = by("overlap");
  if (overlap.length) out.push({ id: "P-OVERLAP", rule: "PR4", addresses: overlap.map((w) => w.id), lessons: [...new Set(overlap.flatMap((w) => w.lessons))],
    idea: "Rank and report Brain-only questions first; measure contribution only on them.",
    preregistration_draft: { fixtures: "not needed: a reporting change", comparison: "Brain-only questions and their experiment outcomes per loop", pass_rule: "reported separately in every result", real_code: "the next loop" } });
  return out;
}

export type LessonStatus = "open" | "fix-in-progress" | "fix-built" | "fix-qualified-on-synthetic-twins" | "helped" | "did-not-help" | "made-worse";
/** Derived: never "helped" from synthetic evidence. Only a real-code loop that names the lesson's check can set the last three. */
export function lessonStatus(l: Lesson): { status: LessonStatus; by: string | null } {
  const cands = CANDIDATES.filter((c) => c.acts_on.includes(l.id));
  if (!cands.length) return { status: "open", by: null };
  const q = cands.map((c) => ({ c, q: ALL_QUALIFICATIONS.find((x) => x.suite === c.qualification_suite) })).find((x) => x.q?.verdict === "qualified-for-real-code-measurement" && x.q.summary.regressions.length === 0);
  if (q) return { status: "fix-qualified-on-synthetic-twins", by: `${q.c.id} (${q.q!.suite})` };
  const built = cands.filter((c) => c.built_in.length);
  return built.length ? { status: "fix-built", by: built.map((c) => c.id).join(", ") } : { status: "fix-in-progress", by: cands.map((c) => c.id).join(", ") };
}

/**
 * Whether a loop's selection reference holds against the committed selection record (`pool`, eval/dev-pool/pool.json): the named
 * candidate is in it at the named HEAD and every check S1 to S7 passed. Grandfathered loops are reported as such, never as valid.
 * Pure: forge.test.ts reads the record and enforces it for every development loop on real code (lesson L12).
 */
export type PoolRecord = { candidates?: Array<{ repository?: string; head?: string; checks?: CheckResult[] }> };
export function selectionValid(l: Pick<Loop, "selection">, pool: PoolRecord | null): { valid: boolean; grandfathered: boolean; why: string[] } {
  const s = l.selection;
  if (!s) return { valid: false, grandfathered: false, why: ["no selection reference"] };
  if ("grandfathered" in s) return { valid: false, grandfathered: true, why: [`grandfathered: ${s.grandfathered}`] };
  if (!pool) return { valid: false, grandfathered: false, why: [`selection record ${s.record} not found`] };
  const c = (pool.candidates ?? []).find((x) => x.repository === s.repository && x.head === s.head);
  if (!c) return { valid: false, grandfathered: false, why: [`${s.repository} @ ${s.head} is not a candidate of ${s.record}`] };
  return allPass(c.checks ?? []) ? { valid: true, grandfathered: false, why: [] } : { valid: false, grandfathered: false, why: [`not every check S1 to S7 passed for ${s.repository}`] };
}

export type Stage = "proposed" | "building" | "built" | "qualified-for-real-code-measurement" | "rejected" | "measured-on-real-code" | "promotion-requested" | "promoted";
/**
 * The furthest stage a candidate has evidence for. REJECTED when its qualification shows any regression (a case the incumbent
 * answers as labelled and it does not) or fails its verdict rule. MEASURED ON REAL CODE only with a loop that ran on a repository
 * chosen by the selection checks (a non-grandfathered selection reference; forge.test.ts holds every such reference valid). The
 * promotion gate is unchanged: only a valid owner-recorded promotion says "promoted".
 */
export function candidateStage(c: Candidate, quals: readonly QualificationRecord[] = ALL_QUALIFICATIONS, loops: readonly Loop[] = LOOPS): { stage: Stage; evidence: string | null } {
  const promo = PROMOTIONS.find((p) => p.candidate === c.id);
  if (promo && promotionValid(promo).valid) return { stage: "promoted", evidence: promo.blind_measurement };
  if (!c.built_in.length) return { stage: "building", evidence: null };
  const q = quals.find((x) => x.suite === c.qualification_suite);
  if (!q) return { stage: "built", evidence: null };
  const where = `${QUALIFICATIONS.includes(q) ? "apps/api/src/brain/forge/qualification.generated.ts" : REACH_QUALIFICATIONS.includes(q) ? "apps/api/src/brain/forge/qualification-reach.generated.ts" : "qualification record"}#${q.suite}`;
  if (q.summary.regressions.length) return { stage: "rejected", evidence: `${where}: regressions ${q.summary.regressions.join(", ")}` };
  if (q.verdict !== "qualified-for-real-code-measurement") return { stage: "rejected", evidence: `${where}: ${q.verdict_rule}` };
  const m = loops.find((l) => l.candidate === c.id && l.setting === "development" && l.real_code && l.ran && l.selection !== null && !("grandfathered" in l.selection));
  if (m) return { stage: "measured-on-real-code", evidence: m.record };
  return { stage: "qualified-for-real-code-measurement", evidence: where };
}

/** The Brain may ask; it may not grant. The returned record is a request, never written to PROMOTIONS by any code. */
export function promotionRequest(candidateId: string): { candidate: string; granted: false; ready: boolean; missing: string[] } {
  const c = CANDIDATES.find((x) => x.id === candidateId); if (!c) return { candidate: candidateId, granted: false, ready: false, missing: ["no such candidate"] };
  const stage = candidateStage(c).stage; const missing: string[] = [];
  if (stage !== "qualified-for-real-code-measurement" && stage !== "measured-on-real-code") missing.push(`stage is ${stage}: qualification first`);
  missing.push("a preregistered measurement on a repository its author has not seen", "the owner's approval", "a review by someone other than the author");
  return { candidate: candidateId, granted: false, ready: false, missing };
}

/** Efficiency of each loop, from its own metrics; NOT MEASURED where the record has no figure. */
export function loopEfficiency() {
  const nm = (x: number | null) => (x === null ? "NOT MEASURED" : x);
  return LOOPS.map((l) => ({ loop: l.id, setting: l.setting, real_code: l.real_code, ran: l.ran, outcome: l.outcome,
    selection: l.selection === null ? null : "grandfathered" in l.selection ? `grandfathered: ${l.selection.grandfathered}` : `${l.selection.record}#${l.selection.repository}@${l.selection.head}`, candidate: l.candidate, questions: nm(l.metrics.questions), brain_only: nm(l.metrics.brain_only),
    graded_results: l.metrics.experiments_run === null || l.metrics.abstained === null ? "NOT MEASURED" : l.metrics.experiments_run - l.metrics.abstained,
    abstention: l.metrics.experiments_run ? `${l.metrics.abstained}/${l.metrics.experiments_run}` : "NOT MEASURED", supported: nm(l.metrics.supported),
    seconds_per_graded_result: "NOT MEASURED", ai_cost_usd: l.metrics.ai_cost_usd, lessons: l.lessons }));
}

export function forgeView() {
  const ws = weaknesses();
  return {
    version: FORGE_VERSION,
    rule: "The Brain proposes, builds, qualifies and measures; it never promotes. Promotion needs the owner, an independent reviewer and a blind measurement.",
    lessons: LESSONS.map((l) => ({ ...l, ...lessonStatus(l) })),
    loops: loopEfficiency(),
    weaknesses: ws, proposals: proposals(ws),
    candidates: CANDIDATES.map((c) => ({ ...c, ...candidateStage(c), promotion: promotionRequest(c.id) })),
    qualifications: ALL_QUALIFICATIONS.map((q) => ({ suite: q.suite, verdict: q.verdict, label: q.label, summary: q.summary })),
    promotions: PROMOTIONS,
    learning: { lessons_recorded: LESSONS.length, lessons_helped_on_real_code: LESSONS.filter((l) => lessonStatus(l).status === "helped").length, improvements_measured: 0 },
  };
}
