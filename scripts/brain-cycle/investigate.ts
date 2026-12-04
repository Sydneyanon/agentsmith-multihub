/**
 * The Brain's investigation step of the daily cycle (Stage 3C to 3F), run after the cells are written and checked.
 *
 *   selection -> comparison units -> engine measurements -> weaknesses -> hypotheses -> graded experiments -> Sentinel -> lessons
 *
 * Writes one file, `brain.json`, beside cells.json (the brain-cycle/state branch). Deterministic: the same cells, raw output and
 * preregistration give the same bytes. Nothing here changes an engine, a mapping, a template, a policy or a candidate's stage.
 * A lesson is recorded only from a graded result that Sentinel did not reject; everything else is reported as open.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Entry } from "../../apps/api/src/library/types.js";
import type { Cell, RawStore } from "./cells.js";
import { BRAIN_RULES_VERSION, compareUnits, detectWeaknesses, engineScores, FAMILY_NOTE, reproductionBySource, SELECTION_RULES, selectionOf, WEAKNESS_RULES, type EngineScore, type Unit, type UnitStatus, type Weakness } from "./brain.js";
import { gradeC1, gradeC2, gradeC3, half, preregCheck, type CandidateRunner, type Grade } from "./experiments.js";
import { generateHypotheses, HYPOTHESIS_RULES_VERSION, type Hypothesis } from "./hypotheses.js";
import { SENTINEL_CHECKS, SENTINEL_VERSION, sentinelReview, type SentinelReview } from "./sentinel.js";

export const BRAIN_FILE = "brain.json";
export const BRAIN_SCHEMA = "agentsmith-brain-cycle-brain/1";
export const C3_CACHE = "raw-cache-c3.json";

export interface Lesson { id: string; from: string; status: "measured" | "not established"; statement: string }
export interface BrainRecord {
  schema: typeof BRAIN_SCHEMA; rules: { brain: string; hypotheses: string; sentinel: string; weakness_rules: typeof WEAKNESS_RULES; selection_rules: typeof SELECTION_RULES; sentinel_checks: typeof SENTINEL_CHECKS; independence: string };
  selection: Array<{ engine: string; decision: string; reason: string; versions: number }>;
  units: { total: number; by_status: Record<UnitStatus, number>; confirmed_findings: 0; confirmed_note: string; list: Unit[] };
  scores: EngineScore[];
  reproduction_by_source: ReturnType<typeof reproductionBySource>;
  weaknesses: Weakness[];
  hypotheses: Hypothesis[];
  preregistration: { file: string; sha256: string | null; ok: boolean; reason: string | null };
  grades: Grade[];
  sentinel: SentinelReview[];
  lessons: Lesson[];
}

export async function investigate(input: { entries: readonly Entry[]; cells: readonly Cell[]; raw: RawStore; store: string; candidateRun: CandidateRunner | null; lockSha256: string | null; log: (s: string) => void }): Promise<BrainRecord> {
  const { entries, cells, raw, store, log } = input;
  const withCode = entries.filter((e) => cells.some((c) => c.entry === e.id && c.version !== "none"));
  const sel = new Map<string, number>();
  for (const s of selectionOf(cells)) { const k = `${s.engine}\u0000${s.decision}\u0000${s.reason}`; sel.set(k, (sel.get(k) ?? 0) + 1); }
  const selection = [...sel].map(([k, versions]) => { const [engine, decision, reason] = k.split("\u0000") as [string, string, string]; return { engine, decision, reason, versions }; })
    .sort((a, b) => a.engine.localeCompare(b.engine) || a.decision.localeCompare(b.decision) || b.versions - a.versions || a.reason.localeCompare(b.reason));
  const units = compareUnits(withCode, cells, raw);
  const by_status = { lead: 0, question: 0, "suspected vulnerability": 0, "reproduced vulnerability": 0, "false positive": 0, "unresolved result": 0 } as Record<UnitStatus, number>;
  for (const u of units) by_status[u.status]++;
  const scores = engineScores(withCode, cells);
  const weaknesses = detectWeaknesses(withCode, cells, raw, scores);

  // experiments, under the registered preregistration only
  const pre = preregCheck(); const grades: Grade[] = []; const regrades: Grade[] = [];
  if (pre.ok) {
    grades.push(gradeC1(withCode, cells, raw), gradeC2(withCode, cells, raw)); regrades.push(gradeC1(withCode, cells, raw), gradeC2(withCode, cells, raw));
    const cacheFile = join(store, C3_CACHE); const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
    const source = (entry: string, version: string) => {
      const e = entries.find((x) => x.id === entry); const p = version === "vulnerable" ? e?.parts.vulnerable_code : e?.parts.fixed_code;
      const c = cells.find((x) => x.entry === entry && x.version === version && x.engine === "foundry"); const f = c?.provenance.input.files[0];
      if (!p?.where || !f) return null; return { path: f.path, text: readFileSync(join(store, p.where), "utf8"), sha256: f.sha256 };
    };
    const c3 = await gradeC3(withCode, cells, raw, source, input.candidateRun, cache, input.lockSha256 ?? "none");
    if (input.candidateRun) writeFileSync(cacheFile, JSON.stringify(cache));
    grades.push(c3); regrades.push(await gradeC3(withCode, cells, raw, source, input.candidateRun ? async () => { throw new Error("regrade must come from the cache"); } : null, cache, input.lockSha256 ?? "none"));
    log(`[brain:cycle] experiments: ${grades.map((g) => `${g.experiment} ${g.result}`).join(", ")}`);
  } else log(`[brain:cycle] experiments NOT graded: ${pre.reason}`);

  const hypotheses = generateHypotheses(weaknesses, units, pre.ok ? (pre.doc as never) : null, grades);
  const minOf = (exp: string) => { const e = pre.ok ? pre.doc.experiments.find((x) => x.id === exp) : null; return e ? Object.values(e.min_sample)[0] ?? null : null; };
  const sentinel = hypotheses.map((h) => {
    const g = grades.find((x) => x.hypothesis === h.id) ?? null; const r = regrades.find((x) => x.hypothesis === h.id) ?? null;
    return sentinelReview(h, g, { cells, exposures: pre.ok ? pre.doc.declared_exposure : [], minSample: g ? minOf(g.experiment) : null, regrade: r, half });
  });
  const lessons: Lesson[] = grades.filter((g) => g.result !== "not_run").map((g) => {
    const s = sentinel.find((x) => x.hypothesis === g.hypothesis);
    if (!s) return { id: `L-${g.experiment}`, from: `${g.experiment} (${g.candidate})`, status: "not established" as const, statement: `${g.candidate}: graded ${g.result} (${g.why}), but this run detected no weakness that raises ${g.hypothesis}, so Sentinel had no hypothesis to review. Nothing is learned from this result.` };
    const measured = s.verdict === "accepted for the owner's review";
    return { id: `L-${g.experiment}`, from: `${g.experiment} (${g.candidate})`, status: measured ? "measured" : "not established",
      statement: measured ? `${g.candidate} met its preregistered criteria on unseen evaluation entries (${g.why}); Sentinel found no reason to reject it. Ready for the owner's review; nothing was promoted.`
        : `${g.candidate}: graded ${g.result} (${g.why}). Sentinel: ${s.verdict}${s.reasons.length ? ` (${s.reasons.join("; ")})` : ""}. Nothing is learned from this result yet.` };
  });
  return { schema: BRAIN_SCHEMA, rules: { brain: BRAIN_RULES_VERSION, hypotheses: HYPOTHESIS_RULES_VERSION, sentinel: SENTINEL_VERSION, weakness_rules: WEAKNESS_RULES, selection_rules: SELECTION_RULES, sentinel_checks: SENTINEL_CHECKS, independence: FAMILY_NOTE },
    selection, units: { total: units.length, by_status, confirmed_findings: 0, confirmed_note: "A confirmed finding needs the owner's review; the cycle never confirms one.", list: units },
    scores, reproduction_by_source: reproductionBySource(cells, raw), weaknesses, hypotheses,
    preregistration: { file: "scripts/brain-cycle/prereg/stage3-experiments-1.json", sha256: pre.ok ? pre.sha256 : null, ok: pre.ok, reason: pre.ok ? null : pre.reason }, grades, sentinel, lessons };
}
export const brainText = (b: BrainRecord): string => `${JSON.stringify(b, null, 1)}\n`;
export function writeBrain(root: string, b: BrainRecord): string { const p = join(root, BRAIN_FILE); const t = brainText(b); if (!existsSync(p) || readFileSync(p, "utf8") !== t) writeFileSync(p, t); return p; }
