import { existsSync, readFileSync, readdirSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYSIS_STEP_KEYS } from "../analysis/solidity/keys.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { runAutopilot } from "../autopilot/autopilot.js";
import { leadTrace, registerBrainRoutes } from "../brain/brain.js";
import { ledgerInstalled, ledgerOfInvestigation, ledgerSummary, recordDecision, recordOutcome, type DecisionInput } from "../brain/ledger.js";
import { decideReproduction, gradeReproduction, REPRODUCTION_POLICY } from "../engine/reproduction/decide.js";
import { processTemplateReproduceStep, processTemplateValidateStep } from "../engine/reproduction/steps.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { ResearchStore } from "../research-state.js";
import { WorkflowWorker } from "../worker.js";
import { applyBrainDraft, rollbackBrainDraft } from "./drafts.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 240_000 });
const QUAL = join(__dirname, "..", "engine", "reproduction", "testing", "qualification");
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");
const TOOLS = process.env["AGENTSMITH_TOOLS_ROOT"] ?? "/root/.cache/agentsmith-tools/image";
const haveTools = existsSync(join(TOOLS, "manifest.json"));
const TOKEN = randomBytes(36).toString("base64url");
/* eslint-disable @typescript-eslint/no-explicit-any */

describe.skipIf(skipIntegration)("decision ledger (draft b2): a decision is recorded before its action and its outcome after", () => {
  let db: TestDatabase; let fx: GitFixture; let runId = "";
  const base = (over: Partial<DecisionInput> = {}): DecisionInput => ({ stage: "engine_allocation", runId, decidedBy: { kind: "policy", id: "test-rule", policyVersion: "test-rule/1" }, observed: { leads: 2 }, believed: "two leads are worth testing",
    prediction: { statement: "at least one fires", basis: "fixed expectation", probability: null }, expected: { seconds: 5, costUsd: 0, information: "supported or not", basis: "fixed" }, rationale: "rule",
    options: [{ kind: "engine", ref: "foundry_validate", selected: true, reason: "can test it" }, { kind: "engine", ref: "slither_scan", selected: false, reason: "not installed" }], ...over });
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(["AcVuln", "AcSafe", "UcVuln", "UcSafe"].map((n) => ({ path: `contracts/${n}.sol`, content: readFileSync(join(QUAL, `${n}.sol`), "utf8") })), { owner: "known", repo: "answers" });
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  it("without the tables nothing is recorded and nothing fails", async () => {
    expect(await ledgerInstalled(db.pool)).toBe(false);
    ({ runId } = await createRepositoryResearchRun(db.pool, { repository: "known/answers", ref: "main" }, "operator", { structuralAnalysis: true }));
    expect(await recordDecision(db.pool, base())).toBeNull(); expect(await recordOutcome(db.pool, null, { whatHappened: "x" })).toBeNull();
    expect(await ledgerOfInvestigation(db.pool, runId)).toEqual([]); expect(await ledgerSummary(db.pool)).toMatchObject({ installed: false, decisions: 0, predictions_recorded: 0 });
  });

  it("stores what was observed, believed, predicted, considered and expected, then the outcome, as separate append-only rows", async () => {
    await applyBrainDraft(db, "b2"); expect(await ledgerInstalled(db.pool)).toBe(true);
    const id = (await recordDecision(db.pool, base()))!;
    let l = await ledgerOfInvestigation(db.pool, runId); expect(l).toHaveLength(1);
    expect(l[0]!.before).toMatchObject({ observed: { leads: 2 }, believed: "two leads are worth testing", prediction: { statement: "at least one fires", probability: null }, prediction_absent_reason: null, expected: { seconds: 5, cost_usd: 0, basis: "fixed" } });
    expect(l[0]!.before.options.map((o) => [o.ref, o.selected])).toEqual([["foundry_validate", true], ["slither_scan", false]]); expect(l[0]!.after).toEqual([]);
    await recordOutcome(db.pool, id, { whatHappened: "one fired", actualSeconds: 7.5, actualCostUsd: 0, predictionCorrect: true, advanced: true, explanation: "written afterwards" });
    l = await ledgerOfInvestigation(db.pool, runId);
    expect(l[0]!.after).toMatchObject([{ kind: "action_result", what_happened: "one fired", actual_seconds: 7.5, prediction_correct: true, advanced_investigation: true, explanation: "written afterwards" }]);
    expect(l[0]!.before.prediction).toEqual({ statement: "at least one fires", basis: "fixed expectation", probability: null }); // the outcome did not touch the prediction
    await expect(recordOutcome(db.pool, id, { whatHappened: "again" })).rejects.toThrow(); // one action result per decision
    for (const sql of ["UPDATE brain_decisions SET believed = 'rewritten'", "DELETE FROM brain_decisions", "UPDATE brain_decision_options SET selected = true", "UPDATE brain_decision_outcomes SET prediction_correct = false", "DELETE FROM brain_decision_outcomes"])
      await expect(db.ownerPool.query(sql)).rejects.toThrow();
    for (const t of ["brain_decisions", "brain_decision_options", "brain_decision_outcomes"]) {
      expect((await db.ownerPool.query("SELECT obj_description($1::regclass) d", [t])).rows[0].d).toBeTruthy();
      expect((await db.ownerPool.query("SELECT a.attname FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attname <> 'id' AND col_description(a.attrelid, a.attnum) IS NULL", [t])).rows).toEqual([]);
    }
  });

  it("ADVERSARIAL: a prediction cannot be invented, omitted without a reason, graded when absent, or attached to an action that already began", async () => {
    await expect(recordDecision(db.pool, base({ options: [] }))).rejects.toThrow(/at least one/);
    await expect(recordDecision(db.pool, base({ prediction: { statement: "s", basis: "b", probability: 1.4 } }))).rejects.toThrow(/between 0 and 1/);
    const ins = (cols: string, vals: string) => db.ownerPool.query(`INSERT INTO brain_decisions (stage, workflow_run_id, decided_by_kind, decided_by, policy_version, observed, believed, expectation_basis, rationale${cols}) VALUES ('stop', '${runId}', 'policy', 'x', 'x/1', '{}', 'b', 'none', 'r'${vals})`);
    await expect(ins("", "")).rejects.toThrow(); // neither a prediction nor a reason for its absence
    await expect(ins(", prediction, prediction_absent_reason", `, '{"statement":"s","basis":"b"}', 'also absent'`)).rejects.toThrow(); // both
    await expect(ins(", prediction", `, '{"statement":"s"}'`)).rejects.toThrow(); // a prediction without its basis
    await expect(db.ownerPool.query(`INSERT INTO brain_decisions (stage, workflow_run_id, decided_by_kind, decided_by, observed, believed, expectation_basis, rationale, prediction_absent_reason) VALUES ('stop', $1, 'policy', 'x', '{}', 'b', 'none', 'r', 'none made')`, [runId])).rejects.toThrow(); // a policy without its version
    const none = (await recordDecision(db.pool, base({ prediction: { absent: "no basis for one" } })))!;
    await expect(recordOutcome(db.pool, none, { whatHappened: "x", predictionCorrect: true })).rejects.toThrow(/made no prediction/);
    // an action that began BEFORE the decision was stored cannot be claimed by it
    const step = (await db.ownerPool.query<{ id: string }>("SELECT id FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence LIMIT 1", [runId])).rows[0]!.id;
    await db.ownerPool.query("UPDATE workflow_steps SET status = 'running', attempt = 1, lease_owner = 't', lease_expires_at = now() + interval '5 minutes', started_at = now() - interval '1 hour' WHERE id = $1", [step]);
    const late = (await recordDecision(db.pool, base()))!;
    await expect(recordOutcome(db.pool, late, { stepId: step, whatHappened: "claimed afterwards", predictionCorrect: true })).rejects.toThrow(/started before decision/);
    // a step of another investigation cannot be attached either
    const other = await createRepositoryResearchRun(db.pool, { repository: "known/answers", ref: "main" });
    const foreign = (await db.ownerPool.query<{ id: string }>("SELECT id FROM workflow_steps WHERE workflow_run_id = $1 LIMIT 1", [other.runId])).rows[0]!.id;
    await expect(recordOutcome(db.pool, late, { stepId: foreign, whatHappened: "x" })).rejects.toThrow(/not a step of the decision/);
    await db.ownerPool.query("UPDATE workflow_steps SET status = 'cancelled' WHERE workflow_run_id = ANY($1::uuid[]) AND status IN ('queued','running')", [[runId, other.runId]]);
    await db.ownerPool.query("UPDATE workflow_runs SET status = 'cancelled' WHERE id = ANY($1::uuid[])", [[runId, other.runId]]);
  });

  it("truth loop with the ledger: the reproduction rule selects and skips with reasons, predicts before acting, is graded after, and the owner's verdict reaches the decision", async () => {
    await applyBrainDraft(db, "b1");
    const { runId: run } = await createRepositoryResearchRun(db.pool, { repository: "known/answers", ref: "main" }, "operator", { structuralAnalysis: true });
    const env = { ...process.env, AGENTSMITH_TOOLS_ROOT: haveTools ? TOOLS : undefined };
    const worker = new WorkflowWorker(db.pool, "ledger-loop", 900, 1); const ctx = { pool: db.pool, worker, workerId: "ledger-loop", heartbeatMs: 2000, env };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "ledger-loop", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], run))!);
    for (const key of ANALYSIS_STEP_KEYS) expect(await dispatchAnalysisStep(ctx, (await worker.claimNext([key], run))!)).toBe(true);
    const leads = (await db.pool.query<{ id: string }>("SELECT id FROM hypotheses WHERE workflow_run_id = $1 ORDER BY created_at, id", [run])).rows.map((r) => r.id);
    expect(leads.length).toBe(2);
    const d = await decideReproduction(db.pool, db.ownerPool, run, randomUUID());
    expect(d).toMatchObject({ decided: "reproduce", selected: leads, skipped: [] }); expect(d.ledgerId).toBeTruthy();
    let rec = (await ledgerOfInvestigation(db.pool, run)).find((x) => x.stage === "reproduction")!;
    expect(rec).toMatchObject({ decided_by_kind: "policy", policy_version: REPRODUCTION_POLICY }); expect(rec.after).toEqual([]); // nothing has run yet
    expect(rec.before.prediction).toMatchObject({ statement: "at least one selected harness fires in two identical runs", probability: null });
    expect(rec.before.options.filter((o) => o.kind === "hypothesis").map((o) => [o.ref, o.selected])).toEqual(leads.map((l) => [l, true]));
    expect(rec.before.options.find((o) => o.ref === "foundry_validate")).toMatchObject({ kind: "engine", selected: true });
    expect(await decideReproduction(db.pool, db.ownerPool, run, randomUUID())).toMatchObject({ decided: "round_already_used", ledgerId: null }); // idempotent: no second round, no second record
    const rw = new WorkflowWorker(db.ownerPool, "ledger-tools", 900, 1); const rctx = { pool: db.ownerPool, worker: rw, workerId: "ledger-tools", env };
    await processTemplateReproduceStep(rctx, (await rw.claimNext(["specialist_reproduce"], run))!);
    await processTemplateValidateStep(rctx, (await rw.claimNext(["foundry_validate"], run))!);
    await gradeReproduction(db.pool, d, run);
    rec = (await ledgerOfInvestigation(db.pool, run)).find((x) => x.stage === "reproduction")!;
    expect(rec.after).toHaveLength(1); expect(rec.after[0]).toMatchObject({ kind: "action_result", actual_cost_usd: 0 }); expect(rec.after[0]!.actual_seconds).toBeGreaterThanOrEqual(0);
    if (haveTools) expect(rec.after[0]).toMatchObject({ prediction_correct: true, advanced_investigation: true });
    else expect(rec.after[0]).toMatchObject({ prediction_correct: false, advanced_investigation: false }); // no tools: nothing fired, and the record says so
    // the owner's verdict reaches the decision that selected the lead, and the trace shows before and after apart
    const app = Fastify(); registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 })); registerBrainRoutes(app, db.pool); await app.ready();
    const res = await app.inject({ method: "POST", url: `/v1/brain/leads/${leads[0]}/adjudication`, headers: { authorization: `Bearer ${TOKEN}` }, payload: { verdict: "confirmed", reasoning: "known-answer fixture: stated vulnerable" } });
    expect(res.statusCode, res.body).toBe(201);
    const t = res.json().trace; const led = t.decisions.ledger.find((x: any) => x.stage === "reproduction");
    expect(t.decisions).toMatchObject({ ledger_installed: true, predictions_recorded: 1 });
    expect(led.after.map((a: any) => [a.kind, a.adjudicated_label])).toEqual([["action_result", null], ["adjudicated_outcome", "confirmed"]]);
    expect(t.experience.records).toHaveLength(1); // b1: stored and linked; still not learning
    const other = (await leadTrace(db.pool, leads[1]!)) as any;
    expect(other.decisions.ledger.find((x: any) => x.stage === "reproduction").after.map((a: any) => a.kind)).toEqual(["action_result", "adjudicated_outcome"]); // the round's decision is shared by both leads
    const v = (await app.inject({ method: "GET", url: "/v1/brain", headers: { authorization: `Bearer ${TOKEN}` } })).json();
    expect(v.ledger.decisions).toMatchObject({ installed: true, predictions_graded: 2 }); expect(v.ledger.predictions_recorded).toBeGreaterThanOrEqual(2);
    expect(v.summary.learned.improvements_measured).toBe(0);
    await app.close();
  });

  it("a refuted lead is skipped with its reason, and with nothing left the rule records that it did not act", async () => {
    const { runId: run } = await createRepositoryResearchRun(db.pool, { repository: "known/answers", ref: "main" }, "operator", { structuralAnalysis: true });
    const worker = new WorkflowWorker(db.pool, "ledger-skip", 900, 1); const ctx = { pool: db.pool, worker, workerId: "ledger-skip", heartbeatMs: 2000 };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "ledger-skip", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], run))!);
    for (const key of ANALYSIS_STEP_KEYS) await dispatchAnalysisStep(ctx, (await worker.claimNext([key], run))!);
    const leads = (await db.pool.query<{ id: string }>("SELECT id FROM hypotheses WHERE workflow_run_id = $1 ORDER BY created_at, id", [run])).rows.map((r) => r.id);
    for (const id of leads) await new ResearchStore(db.pool).withdraw("owner", id, "test: withdrawn");
    const d = await decideReproduction(db.pool, db.ownerPool, run, randomUUID());
    expect(d).toMatchObject({ decided: "nothing_to_reproduce", selected: [], decisionId: null }); expect(d.skipped.map((s) => s.reason)).toEqual(["withdrawn", "withdrawn"]);
    const rec = (await ledgerOfInvestigation(db.pool, run)).find((x) => x.stage === "reproduction")!;
    expect(rec.before.prediction).toBeNull(); expect(rec.before.prediction_absent_reason).toMatch(/no action is taken/);
    expect(rec.before.options.find((o) => o.ref === "foundry_validate")).toMatchObject({ selected: false });
    expect((await db.pool.query("SELECT count(*)::int n FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'foundry_validate'", [run])).rows[0].n).toBe(0); // Foundry was not run on everything
  });

  it("the rollback removes the ledger and every writer goes quiet again", async () => {
    await rollbackBrainDraft(db, "b2"); expect(await ledgerInstalled(db.pool)).toBe(false);
    expect(await recordDecision(db.pool, base({ runId: null, repository: "known/answers" }))).toBeNull();
  });
});

describe.skipIf(skipIntegration)("decision ledger: the autopilot records each target decision before the run executes, and the run's outcome after", () => {
  let db: TestDatabase; let fx: GitFixture; let github: FakeSource; const logs: Array<Record<string, unknown>> = [];
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ approvalsGate: true }); await applyBrainDraft(db, "b2");
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vault" });
    github = new FakeSource(fx, { repositoryId: 4242 });
    const resolved = { projectName: { value: "Acme Vault" }, maxReward: { value: 250000 }, officialUrl: { value: "https://audits.sherlock.xyz/bug-bounties/777" }, chains: { value: ["Ethereum"] } };
    const id = (await db.ownerPool.query<{ id: string }>(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification) VALUES ('sherlock:777', 'Acme Vault', 'acme vault', $1::jsonb, 'active', 'official_confirmed') RETURNING id`, [JSON.stringify(resolved)])).rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id)
      VALUES ($1, 'acme/vault', 'https://audits.sherlock.xyz/bug-bounties/777', 'scope table', 'official_page', 'official_documentation', 'high', 'main', 4242)`, [id]);
    await db.ownerPool.query("UPDATE autopilot_control SET enabled = true");
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  it("a taken target: one decision with its observations, skipped engines and no invented prediction; then one outcome from the run's rows", async () => {
    const r = await runAutopilot({ pool: db.ownerPool, github, workerId: "autopilot-ledger", log: (o) => logs.push(o) });
    const run = r.evaluated[0]!; expect(run).toMatchObject({ verdict: "pass", run_status: "succeeded" }); expect(logs.filter((l) => l["msg"] === "ledger_write_failed")).toEqual([]);
    const l = await ledgerOfInvestigation(db.pool, run.run_id!); expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ stage: "target_selection", repository: "acme/vault", decided_by: "autopilot", decided_by_kind: "policy" }); expect(l[0]!.policy_version).toMatch(/^agentsmith-autopilot\//);
    expect(l[0]!.before.prediction).toBeNull(); expect(l[0]!.before.prediction_absent_reason).toMatch(/no calibrated predictor/);
    expect(l[0]!.before.observed).toMatchObject({ queue_position: 1, commit_pinned: true }); expect(l[0]!.before.expected).toMatchObject({ seconds: null, cost_usd: 0 }); expect(l[0]!.before.expected.basis).toMatch(/three are needed/);
    expect(Object.fromEntries(l[0]!.before.options.map((o) => [o.ref, o.selected]))).toMatchObject({ "acme/vault": true, analyze_structure: true, challenge_leads: true, slither_scan: false, foundry_validate: false, specialist_review: false });
    // the engine choices are the router's, each with its rule: the structural engine first, Slither and Foundry not available on this machine
    const why = Object.fromEntries(l[0]!.before.options.filter((o) => o.kind !== "target").map((o) => [o.ref, o.reason]));
    expect(why["analyze_structure"]).toMatch(/^brain-engine-router\/1 R6: first producer/); expect(why["slither_scan"]).toMatch(/^brain-engine-router\/1 R[34]: /); expect(why["foundry_validate"]).toMatch(/^brain-engine-router\/1 R[345]: /); expect(why["specialist_review"]).toMatch(/R2: no unattended role/);
    expect(l[0]!.after).toHaveLength(1); expect(l[0]!.after[0]).toMatchObject({ kind: "action_result", prediction_correct: null, actual_cost_usd: 0 }); expect(l[0]!.after[0]!.what_happened).toMatch(/^Run succeeded: \d+ lead\(s\) stored/);
    // the decision was stored before the first step started
    const first = (await db.pool.query("SELECT min(started_at) s FROM workflow_steps WHERE workflow_run_id = $1", [run.run_id])).rows[0].s as Date;
    expect(Date.parse(l[0]!.at!)).toBeLessThanOrEqual(first.getTime());
  });

  it("a refused target is a recorded non-action: the failed rule is the reason, no run exists, and the same commit is not taken twice", async () => {
    const r = await runAutopilot({ pool: db.ownerPool, github, workerId: "autopilot-ledger", log: (o) => logs.push(o) });
    expect(r.evaluated).toMatchObject([{ verdict: "fail", failed: ["not_already_analysed"] }]);
    const s = (await ledgerSummary(db.pool)) as any; expect(s).toMatchObject({ installed: true, decisions: 2, predictions_recorded: 0, action_results: 1, by_stage: { target_selection: 2 } });
    const refusal = s.recent.find((d: any) => d.investigation_id === null);
    expect(refusal.before.options).toMatchObject([{ kind: "target", ref: "acme/vault", selected: false }]); expect(refusal.before.options[0].reason).toMatch(/not_already_analysed/); expect(refusal.after).toEqual([]);
    expect((await db.pool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n).toBe(1);
  });
});
