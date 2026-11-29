import type { Pool, PoolClient } from "pg";
import { identifyLead, LeadSourceIndex, type LeadKeyEntryV2 } from "../../analysis/solidity/lead-identity.js";
import { computeChallenge, externalLeadsAsStored, readOrRederiveSharedModelOfRun, readSnapshotSources, recordChallenge } from "../../analysis/solidity/pipeline.js";
import { readBaseModel } from "../../analysis/solidity/shared-model.js";
import { sealedSnapshot, withHeartbeat } from "../../analysis/solidity/step.js";
import { ResearchStore } from "../../research-state.js";
import type { ClaimedStep, WorkflowWorker } from "../../worker.js";
import { runTemplateReproduction } from "../reproduction/run-template.js";
import { TEMPLATES } from "../reproduction/registry.js";
import { compileContextOfRun } from "../reproduction/steps.js";
import { toolSource } from "../tools/tools-image.js";
import { RULES_SHA256, weirdnessQuestions, WEIRDNESS_IDENTITY, type Question } from "./rules.js";

/**
 * Weirdness v0 inside the shared pipeline (local development). Two steps are appended to a FINISHED repository_research run:
 *
 *   weirdness_questions (generator)  reads the shared model BY HASH (re-hashed on read) and the base model it names, re-parses the sealed
 *                                    sources, runs the preregistered rules, and records every question as a hypothesis (generator
 *                                    weirdness-rules@0, one hash-verified primary span) with a scheme-2 lead key, plus its relation to
 *                                    the run's other leads (same statement / same function; nothing is merged);
 *   weirdness_challenge (evaluator)  challenges the questions with the EXISTING execution validators (`computeChallenge`, the question's
 *                                    `challenge_as` as the class; same parser substrate) and, where a preregistered template fits, with
 *                                    the Foundry template reproducer (evm-execution). Foundry results are reproduction RECORDS in the
 *                                    step output, never evaluations and never `contradicts` (P1/P2 are not implemented).
 *
 * Weirdness never evaluates its own questions (the store and 0016 refuse it as well). Every question is kept, whatever its outcome.
 */
export const WEIRDNESS_QUESTIONS_STEP = "weirdness_questions";
export const WEIRDNESS_CHALLENGE_STEP = "weirdness_challenge";
const GENERATOR = { kind: "deterministic_rule" as const, id: WEIRDNESS_IDENTITY.id, version: WEIRDNESS_IDENTITY.version };
type Ctx = { pool: Pool; worker: WorkflowWorker; workerId: string; env?: Record<string, string | undefined> };

export async function appendWeirdness(client: Pick<PoolClient, "query">, runId: string, createdBy: string): Promise<void> {
  const run = (await client.query<{ status: string; correlation_id: string; n: number }>(
    "SELECT r.status, r.correlation_id, (SELECT coalesce(max(sequence), -1) FROM workflow_steps WHERE workflow_run_id = r.id) n FROM workflow_runs r WHERE r.id = $1 FOR UPDATE", [runId])).rows[0];
  if (!run || run.status !== "succeeded") throw new Error("Weirdness continues a finished run only");
  if ((await client.query("SELECT 1 FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, WEIRDNESS_QUESTIONS_STEP])).rows.length) throw new Error("this run already has its Weirdness stage");
  const input = JSON.stringify({ rules_sha256: RULES_SHA256, identity: WEIRDNESS_IDENTITY });
  await client.query("INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, $2, $3, 'generator', $4::jsonb), ($1, $5, $6, 'evaluator', $4::jsonb)",
    [runId, WEIRDNESS_QUESTIONS_STEP, run.n + 1, input, WEIRDNESS_CHALLENGE_STEP, run.n + 2]);
  await client.query("UPDATE workflow_runs SET status = 'queued', completed_at = NULL WHERE id = $1", [runId]);
  await client.query(`INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, reason, payload) VALUES ($1, 'research_run.continued', 'workflow_run', $2, $3, 'Weirdness v0 stage appended (local development)', $4::jsonb)`,
    [createdBy, runId, run.correlation_id, input]);
}

type OtherLead = { hypothesis_id: string; step: string; generator: string; class: string; contract: string; function: string; mechanism: string[] };
async function otherLeads(db: Pick<Pool, "query">, runId: string): Promise<OtherLead[]> {
  const rows = (await db.query<{ step_key: string; output: { lead_keys?: LeadKeyEntryV2[] } }>(
    "SELECT step_key, output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key IN ('analyze_structure', 'slither_scan') AND status = 'succeeded'", [runId])).rows;
  return rows.flatMap((r) => (r.output?.lead_keys ?? []).map((e) => ({ hypothesis_id: e.hypothesis_id, step: r.step_key, generator: r.step_key === "slither_scan" ? "slither" : "solidity-structural-specialists",
    class: e.anchor.class, contract: e.anchor.contract, function: e.anchor.function, mechanism: e.anchor.mechanism })));
}

export async function processWeirdnessQuestionsStep(ctx: Ctx, step: ClaimedStep): Promise<void> {
  const lease = { stepId: step.id, workerId: ctx.workerId }; const store = new ResearchStore(ctx.pool); const started = Date.now();
  const snap = await sealedSnapshot(ctx.pool, store, step.workflow_run_id);
  await withHeartbeat(ctx, step, async () => {
    const sources = await readSnapshotSources(ctx.pool, snap.snapshotId);
    // the shared model by hash, or (too large to store) its verified re-derivation with the run's dependency manifest (pipeline.ts)
    const m = await readOrRederiveSharedModelOfRun(ctx.pool, step.workflow_run_id, "weirdness rules");
    if (!m.read.available) { await ctx.worker.complete(step.id, { status: "abstained", reason: m.read.reason, model: m.record }); return; }
    const read = m.read; const base = m.base ?? await readBaseModel(ctx.pool, read.base_sha256);
    const result = weirdnessQuestions({ sources, shared: read.doc, sharedSha256: read.sha256, base });
    const ix = new LeadSourceIndex(sources, read.doc, { model_sha256: read.sha256, repository: snap.repository, commit_sha: snap.commitSha, manifest_sha256: snap.manifestSha256 });
    const others = await otherLeads(ctx.pool, step.workflow_run_id);
    const recorded: Array<Record<string, unknown>> = []; const leadKeys: LeadKeyEntryV2[] = [];
    for (const q of result.questions) {
      const span = await store.createEvidenceSpan(lease, { snapshotId: snap.snapshotId, path: q.file, lineStart: q.line, lineEnd: q.line });
      const h = await store.createHypothesis(lease, { snapshotId: snap.snapshotId, family: `weirdness-${q.rule.toLowerCase()}`, claim: `QUESTION (Weirdness ${q.rule}, ${q.strength}): ${q.question}`.slice(0, 2000),
        rationale: `A preregistered comparative rule (${q.class}, rules ${RULES_SHA256.slice(0, 12)}) found that ${q.function_id} differs from its comparison set (${q.comparison_scope}: ${q.comparison_set.length} member(s)) in ${q.differs_in}. This is a QUESTION, not a finding: the difference may be intended. Evidence: ${q.evidence.map((e) => `${e.file}:${e.line_start}`).join(", ")}.`.slice(0, 7900),
        requiredChecks: [q.challenge_as ? `independent challenge as ${q.challenge_as}` : "no validator exists: the question stays open", "a reason for the difference (intended design, other guard, other path)"],
        alternativeExplanations: ["the difference is intended", "the guard or bound lives elsewhere (caller, modifier, other contract)", "the comparison set is not truly comparable"],
        generator: GENERATOR, spans: [{ spanId: span, role: "primary" }] });
      const id = identifyLead(ix, { class: q.class, contract: q.contract, function: q.function, file: q.file, line: q.line, mechanismLines: q.mechanism_lines, written: q.written });
      leadKeys.push({ hypothesis_id: h.id, ...id });
      const sameFn = others.filter((o) => o.contract === id.anchor.contract && o.function.replace(/\(.*$/, "") === q.function);
      const sameStmt = sameFn.filter((o) => o.mechanism.some((t) => id.anchor.mechanism.includes(t)));
      recorded.push({ hypothesis_id: h.id, span_id: span, question: q, lead_key: id.lead_key,
        investigation: { relation: sameStmt.length ? "same_statement" : sameFn.length ? "same_function" : "none", same_statement: sameStmt.map((o) => ({ hypothesis_id: o.hypothesis_id, generator: o.generator, class: o.class })),
          same_function: sameFn.filter((o) => !sameStmt.includes(o)).map((o) => ({ hypothesis_id: o.hypothesis_id, generator: o.generator, class: o.class })), merged: false } });
    }
    await ctx.worker.complete(step.id, { status: "questions_recorded", generator: { ...WEIRDNESS_IDENTITY, runtime: "in_process (deterministic)" }, rules_sha256: RULES_SHA256, preregistration_commit: "552f4d5",
      model: m.record, base_sha256: read.base_sha256, considered: result.considered, questions: recorded, lead_keys: leadKeys.sort((a, b) => (a.lead_key < b.lead_key ? -1 : 1)),
      snapshot_id: snap.snapshotId, wall_ms: Date.now() - started });
  });
}


const TEMPLATE_CLASSES = new Set(Object.values(TEMPLATES).flatMap((t) => t.classes));
export async function processWeirdnessChallengeStep(ctx: Ctx, step: ClaimedStep): Promise<void> {
  const lease = { stepId: step.id, workerId: ctx.workerId }; const store = new ResearchStore(ctx.pool); const started = Date.now(); const env = ctx.env ?? process.env;
  const snap = await sealedSnapshot(ctx.pool, store, step.workflow_run_id);
  await withHeartbeat(ctx, step, async () => {
    const out = (await ctx.pool.query<{ output: { questions?: Array<{ hypothesis_id: string; question: Question }> } }>("SELECT output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [step.workflow_run_id, WEIRDNESS_QUESTIONS_STEP])).rows[0]?.output;
    const qs = out?.questions ?? []; const sources = await readSnapshotSources(ctx.pool, snap.snapshotId);
    // 1. the existing execution validators (same parser substrate): the question's challenge class, or no-independent-validator
    const stored = await externalLeadsAsStored(ctx.pool, `${WEIRDNESS_IDENTITY.id}@${WEIRDNESS_IDENTITY.version}`, qs.map((r) => ({ hypothesisId: r.hypothesis_id, class: r.question.challenge_as ?? r.question.class, contract: r.question.contract, function: r.question.function, file: r.question.file, line: r.question.line })));
    const planned = computeChallenge(sources, stored);
    await recordChallenge(store, lease, snap.snapshotId, planned, "direct-worker");
    // 2. Foundry templates (evm-execution), where one fits: reproduction records only
    const source = toolSource(env); const files = sources.map((s) => ({ path: s.path, content: Buffer.from(s.text, "utf8") }));
    const foundry: Array<Record<string, unknown>> = []; const context = await compileContextOfRun(ctx.pool, step.workflow_run_id);
    for (const r of qs) {
      const cls = r.question.challenge_as;
      if (!cls || !TEMPLATE_CLASSES.has(cls)) { foundry.push({ hypothesis_id: r.hypothesis_id, attempted: false, reason: cls ? `no preregistered template for ${cls}` : "no challenge class" }); continue; }
      if (source.mode !== "image") { foundry.push({ hypothesis_id: r.hypothesis_id, attempted: false, reason: "no verified tools image" }); continue; }
      const t = await runTemplateReproduction({ files, anchor: { file: r.question.file, contract: r.question.contract.replace(/@.*$/, ""), function: r.question.function }, cls, image: source.image, ...(context ? { context } : {}) });
      foundry.push({ hypothesis_id: r.hypothesis_id, attempted: true, class: cls, status: t.status, template: t.author.template, derived: t.derived, abstention: t.abstention ?? null, failure: t.failure ?? null, test_sha256: t.author.test_sha256 });
    }
    await ctx.worker.complete(step.id, { status: "challenged", evaluators: { validators: "execution validators (agentsmith-solidity-parser: SAME substrate as Weirdness)", foundry: "foundry-forge (evm-execution), template reproduction records, never evaluations" },
      evaluations: planned.map((p) => ({ hypothesis_id: p.hypothesisId, evaluator: p.evaluatorId, outcome: p.outcome, rationale: p.rationale.slice(0, 600) })), foundry, snapshot_id: snap.snapshotId, wall_ms: Date.now() - started });
  });
}
