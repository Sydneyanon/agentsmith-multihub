import type { Pool } from "pg";
import { expectedSeconds, recordDecision, recordOutcome, type DecisionOption } from "../../brain/ledger.js";
import { reproductionRoundUsed } from "../reproduction.js";
import { TEMPLATES } from "./registry.js";
import { appendTemplateReproduction, leadAnchors } from "./steps.js";

/**
 * The Brain's reproduction decision for one investigation: a fixed, explainable rule, version below. No learned component.
 *
 *   select a lead  when  its class has a preregistered EVIDENCE template  and  no challenge has refuted it  and  it is not withdrawn
 *   skip a lead    otherwise, with the reason stored (no template for the class, refuted by challenge, withdrawn)
 *
 * It does not run every engine on everything: Foundry is selected only for the leads the rule keeps. The decision is written to the
 * ledger BEFORE the round is appended, with one yes/no prediction per round ("at least one harness fires") that has no probability,
 * because nothing calibrated exists. `gradeReproduction` writes the outcome afterwards from the stored evaluations.
 * Local tool runs only: like the rest of engine/reproduction, this is not part of the production build.
 */
export const REPRODUCTION_POLICY = "brain-reproduction-rule/1";
const MAX_ROUND = 50;

export interface ReproductionDecision { decided: "reproduce" | "nothing_to_reproduce" | "round_already_used"; ledgerId: string | null; decisionId: string | null; selected: string[]; skipped: Array<{ lead: string; reason: string }> }

export async function decideReproduction(pool: Pool, ownerPool: Pool, runId: string, decisionId: string): Promise<ReproductionDecision> {
  if (await reproductionRoundUsed(pool, runId)) return { decided: "round_already_used", ledgerId: null, decisionId: null, selected: [], skipped: [] };
  const evidenceClasses = new Set(Object.values(TEMPLATES).filter((t) => t.useAs === "evidence").flatMap((t) => t.classes));
  const anchors = await leadAnchors(pool, runId);
  const leads = (await pool.query<{ id: string; family: string; refuted: boolean; supported: boolean; withdrawn: boolean }>(`SELECT h.id, h.family,
      EXISTS (SELECT 1 FROM hypothesis_evaluations v WHERE v.hypothesis_id = h.id AND v.outcome IN ('weakens','contradicts')) AS refuted,
      EXISTS (SELECT 1 FROM hypothesis_evaluations v WHERE v.hypothesis_id = h.id AND v.outcome = 'supports') AS supported,
      EXISTS (SELECT 1 FROM hypothesis_events e WHERE e.hypothesis_id = h.id AND e.event_type = 'withdrawn') AS withdrawn
    FROM hypotheses h WHERE h.workflow_run_id = $1 ORDER BY h.created_at, h.id`, [runId])).rows;
  const selected: string[] = []; const skipped: Array<{ lead: string; reason: string }> = []; const options: DecisionOption[] = [];
  for (const l of leads) {
    const cls = anchors.get(l.id)?.cls;
    const why = l.withdrawn ? "withdrawn" : l.refuted ? "refuted by the challenge stage: reproducing a refuted lead is not the next best use of the round"
      : !cls ? "the run recorded no anchor for this lead, so no harness can be written" : !evidenceClasses.has(cls) ? `no preregistered evidence template for class ${cls}`
      : selected.length >= MAX_ROUND ? `the round holds at most ${MAX_ROUND} leads` : null;
    if (why) { skipped.push({ lead: l.id, reason: why }); options.push({ kind: "hypothesis", ref: l.id, selected: false, reason: why }); }
    else { selected.push(l.id); options.push({ kind: "hypothesis", ref: l.id, selected: true, reason: `class ${cls} has a preregistered evidence template and the lead ${l.supported ? "survived" : "was not refuted by"} challenge` }); }
  }
  options.push({ kind: "engine", ref: "foundry_validate", selected: selected.length > 0, reason: selected.length ? "executes the harnesses twice, offline, in the sandbox" : "no lead qualifies, so Foundry is not run" });
  const exp = selected.length ? await expectedSeconds(pool, ["specialist_reproduce", "foundry_validate"]) : { seconds: null, basis: "no action is taken" };
  const ledgerId = await recordDecision(pool, { stage: "reproduction", runId, decidedBy: { kind: "policy", id: "brain-reproduction-rule", policyVersion: REPRODUCTION_POLICY },
    observed: { leads: leads.length, refuted_by_challenge: leads.filter((l) => l.refuted).length, withdrawn: leads.filter((l) => l.withdrawn).length, with_evidence_template: leads.filter((l) => evidenceClasses.has(anchors.get(l.id)?.cls ?? "")).length, evidence_classes: [...evidenceClasses].sort() },
    believed: selected.length ? `${selected.length} of ${leads.length} lead(s) can be tested by execution and are worth the round.` : `None of the ${leads.length} lead(s) can be tested by a preregistered template.`,
    prediction: selected.length ? { statement: "at least one selected harness fires in two identical runs", basis: "fixed expectation of the rule; not calibrated", probability: null } : { absent: "no action is taken, so there is nothing to predict" },
    expected: { seconds: exp.seconds, costUsd: selected.length ? 0 : null, information: selected.length ? "for each selected lead: supported by execution, weakened, or inconclusive" : null, basis: `${exp.basis}; local tools have no paid cost` },
    rationale: `Rule ${REPRODUCTION_POLICY}: reproduce a lead when its class has a preregistered evidence template, no challenge refuted it and it is not withdrawn.`,
    options: options.length ? options : [{ kind: "action", ref: "reproduce", selected: false, reason: "the investigation has no leads" }] });
  if (!selected.length) return { decided: "nothing_to_reproduce", ledgerId, decisionId: null, selected, skipped };
  const c = await ownerPool.connect();
  try { await c.query("BEGIN"); await appendTemplateReproduction(c, { decisionId, hypothesisIds: [...selected].sort() }, REPRODUCTION_POLICY); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
  return { decided: "reproduce", ledgerId, decisionId, selected, skipped };
}

/** After the Foundry step: what it recorded, the time it took, and whether the decision's prediction held. From stored rows only. */
export async function gradeReproduction(pool: Pool, d: ReproductionDecision, runId: string): Promise<void> {
  if (!d.ledgerId || d.decided !== "reproduce") return;
  const step = (await pool.query<{ id: string; status: string; s: string | null }>(`SELECT id, status, (SELECT sum(extract(epoch FROM completed_at - started_at)) FROM workflow_steps WHERE workflow_run_id = $1 AND step_key IN ('specialist_reproduce','foundry_validate'))::text AS s
      FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'foundry_validate'`, [runId])).rows[0];
  const evals = (await pool.query<{ id: string; outcome: string }>("SELECT v.id, v.outcome FROM hypothesis_evaluations v WHERE v.evaluator_id = 'foundry-forge' AND v.hypothesis_id = ANY($1::uuid[])", [d.selected])).rows;
  const n = (o: string) => evals.filter((e) => e.outcome === o).length; const done = step?.status === "succeeded";
  await recordOutcome(pool, d.ledgerId, { stepId: step?.id ?? null, actualSeconds: step?.s ? Math.round(Number(step.s) * 10) / 10 : null, actualCostUsd: 0, evidence: evals.map((e) => ({ kind: "evaluation", id: e.id })),
    whatHappened: `Foundry step ${step?.status ?? "missing"}: ${n("supports")} supported by execution, ${n("weakens")} weakened, ${n("inconclusive")} inconclusive, of ${d.selected.length} selected. Advanced = at least one lead moved to supported or weakened.`,
    predictionCorrect: done ? n("supports") > 0 : null, advanced: done ? n("supports") + n("weakens") > 0 : false });
}
