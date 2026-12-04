import { decideSlither, learn, type SlitherExperience } from "./selection-learning.js";
import { structuralTimeC1 } from "../../engine/candidates/structural-time-c1.js";

/**
 * The Brain's investigation planner with loop memory (development path; the production Brain is unchanged). Before an investigation it
 * RETRIEVES stored experience records from loop memory (eval/loop/memory/*.json) and lets them change the plan; every change cites the
 * record. Without memory it plans exactly like today's Brain (the baseline), so the difference between the two plans is what was learned.
 *
 *  - slither-compile experience (EXP-0002): skip Slither where past runs of the same pragma family failed to compile (LX-0002 policy).
 *  - time-manipulation lesson (EXP-0001): the structural engine has no time-manipulation rule; candidate structural-time/c1 passed its
 *    registered test on injected bugs and awaits the owner. Its findings are added as SHADOW LEADS: labelled candidate, never findings,
 *    never counted, until the owner approves.
 */
export interface MemoryRecord { id: string; kind: "slither-compile-experience" | "lesson"; recorded_at: string; source: string; summary: string;
  records?: SlitherExperience[]; lesson?: { blind_spot: string; candidate: string; candidate_state: string; claim_limit: string } }
export interface PlanStep { engine: string; action: "run" | "skip" | "shadow"; reason: string; cites: string[] }
export interface Plan { file: string; steps: PlanStep[]; retrieved: string[]; shadow_leads: Array<{ line: number; kind: string; candidate: string }> }

export function planInvestigation(file: { path: string; text: string }, memory: readonly MemoryRecord[]): Plan {
  const retrieved = new Set<string>(); const steps: PlanStep[] = [{ engine: "structural", action: "run", reason: "active analyzer", cites: [] }];
  const exp = memory.filter((m) => m.kind === "slither-compile-experience");
  const table = learn(exp.flatMap((m) => m.records ?? []));
  const d = decideSlither(table, file.text);
  if (exp.length) exp.forEach((m) => retrieved.add(m.id));
  steps.push(d.decision === "abstain" ? { engine: "slither", action: "skip", reason: d.reason, cites: exp.map((m) => m.id) } : { engine: "slither", action: "run", reason: exp.length ? d.reason : "baseline: Slither runs on every Solidity file", cites: exp.length ? exp.map((m) => m.id) : [] });
  const lesson = memory.find((m) => m.kind === "lesson" && m.lesson?.candidate === "structural-time/c1");
  let shadow: Plan["shadow_leads"] = [];
  if (lesson && /timestamp|\bnow\b/.test(file.text)) {
    retrieved.add(lesson.id);
    shadow = structuralTimeC1([file]).findings.map((f) => ({ line: f.line, kind: f.kind, candidate: "structural-time/c1" }));
    steps.push({ engine: "structural-time/c1", action: "shadow", reason: `memory ${lesson.id}: ${lesson.lesson!.blind_spot}; candidate ${lesson.lesson!.candidate_state}; leads are labelled candidate and not counted (${lesson.lesson!.claim_limit})`, cites: [lesson.id] });
  }
  return { file: file.path, steps, retrieved: [...retrieved], shadow_leads: shadow };
}
