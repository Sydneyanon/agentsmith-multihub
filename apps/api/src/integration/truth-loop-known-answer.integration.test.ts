import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYSIS_STEP_KEYS } from "../analysis/solidity/keys.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { brainView, leadTrace, registerBrainRoutes } from "../brain/brain.js";
import { appendTemplateReproduction, leadAnchors, processTemplateReproduceStep, processTemplateValidateStep } from "../engine/reproduction/steps.js";
import { TEMPLATES } from "../engine/reproduction/registry.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { WorkflowWorker } from "../worker.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 240_000 });
const QUAL = join(__dirname, "..", "engine", "reproduction", "testing", "qualification");
const TOOLS = process.env["AGENTSMITH_TOOLS_ROOT"] ?? "/root/.cache/agentsmith-tools/image";
const haveTools = existsSync(join(TOOLS, "manifest.json"));
const TOKEN = "k".repeat(48);

/**
 * THE TRUTH LOOP ON KNOWN-ANSWER CASES, with one investigation id from lead to experience, on PRODUCTION MIGRATIONS ONLY (no draft
 * table: `research_effort`, `research_decisions` are absent here, as they are in production).
 *
 * The cases are the self-authored qualification fixtures (not sealed, never evaluation material): for each class a contract whose
 * answer is "vulnerable" and one whose answer is "safe". Lead and challenge are the production structural pipeline; reproduction is the
 * preregistered template author and the pinned forge from the verified local tools image (skipped, and said so, where no image
 * is installed); adjudication goes through the owner's HTTP route; the result is read back through the Brain's own trace.
 */
describe.skipIf(skipIntegration)("truth loop, known-answer cases: lead -> challenge -> reproduction -> adjudication -> experience under one investigation id", () => {
  let db: TestDatabase; let fx: GitFixture;
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(["AcVuln", "AcSafe", "UcVuln", "UcSafe"].map((n) => ({ path: `contracts/${n}.sol`, content: readFileSync(join(QUAL, `${n}.sol`), "utf8") })), { owner: "known", repo: "answers" });
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  it("follows each lead through all five stages; the vulnerable contracts reproduce, the safe ones do not, and nothing is called learned", async () => {
    for (const t of ["research_effort", "research_decisions", "hypothesis_outcomes"]) expect((await db.ownerPool.query("SELECT to_regclass($1) t", [t])).rows[0].t, `${t} must be absent: this run uses production tables only`).toBeNull();

    // LEAD + CHALLENGE: the production pipeline on a sealed, commit-pinned snapshot
    const { runId } = await createRepositoryResearchRun(db.pool, { repository: "known/answers", ref: "main" }, "operator", { structuralAnalysis: true });
    const worker = new WorkflowWorker(db.pool, "truth-loop", 900, 1); const ctx = { pool: db.pool, worker, workerId: "truth-loop", heartbeatMs: 2000, env: { ...process.env, AGENTSMITH_TOOLS_ROOT: haveTools ? TOOLS : undefined } };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "truth-loop", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], runId))!);
    for (const key of ANALYSIS_STEP_KEYS) expect(await dispatchAnalysisStep(ctx, (await worker.claimNext([key], runId))!)).toBe(true);
    const anchors = await leadAnchors(db.pool, runId);
    const evidenceClasses = new Set(Object.values(TEMPLATES).filter((t) => t.useAs === "evidence").flatMap((t) => t.classes));
    const leads = [...anchors].map(([id, a]) => ({ id, contract: a.anchor.contract, fn: a.anchor.function, cls: a.cls }));
    const reproducible = leads.filter((l) => evidenceClasses.has(l.cls));
    expect(reproducible.length).toBeGreaterThan(0);

    // REPRODUCTION: one round appended to the same run, decided by a recorded decision id (kept in the run's audit event)
    const decisionId = randomUUID(); const c = await db.ownerPool.connect();
    try { await c.query("BEGIN"); await appendTemplateReproduction(c, { decisionId, hypothesisIds: reproducible.map((l) => l.id).sort() }, "owner"); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    const rw = new WorkflowWorker(db.ownerPool, "truth-loop-tools", 900, 1); const rctx = { pool: db.ownerPool, worker: rw, workerId: "truth-loop-tools", env: ctx.env };
    await processTemplateReproduceStep(rctx, (await rw.claimNext(["specialist_reproduce"], runId))!);
    await processTemplateValidateStep(rctx, (await rw.claimNext(["foundry_validate"], runId))!);
    expect((await db.pool.query("SELECT status FROM workflow_runs WHERE id = $1", [runId])).rows[0].status).toBe("succeeded");
    expect((await db.pool.query("SELECT payload->>'decision_id' d FROM audit_events WHERE action = 'research_run.continued' AND entity_id = $1", [runId])).rows[0].d).toBe(decisionId);

    // ADJUDICATION: the owner's route, with the known answer as the ground truth the owner applies
    const app = Fastify(); registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 })); registerBrainRoutes(app, db.pool); await app.ready();
    const answer = (contract: string) => (/Vuln$/.test(contract) ? "confirmed" : "false_positive");
    const record: Array<Record<string, unknown>> = [];
    for (const l of leads) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const before = (await leadTrace(db.pool, l.id)) as any; const forge: string[] = before.reproduction.evaluations.map((e: { outcome: string }) => e.outcome);
      const verdict = evidenceClasses.has(l.cls) ? answer(l.contract) : "insufficient_evidence";
      const res = await app.inject({ method: "POST", url: `/v1/brain/leads/${l.id}/adjudication`, headers: { authorization: `Bearer ${TOKEN}` },
        payload: { verdict, reasoning: `Known-answer fixture ${l.contract}: the fixture's stated answer is ${/Vuln$/.test(l.contract) ? "vulnerable" : "safe"}; reproduction recorded ${forge.join(",") || "nothing"}.` } });
      expect(res.statusCode, res.body).toBe(201);
      const t = res.json().trace;
      // ONE investigation id across all five stages
      expect(t.investigation_id).toBe(runId); expect(t.lead_id).toBe(l.id);
      expect(t.challenge.length).toBeGreaterThan(0); expect(t.adjudication).toHaveLength(1);
      expect(t.experience.linked).toBe(false); // stored verdict, not learning
      // the decisions of the investigation are in the same trace: which engines ran, which did not, and the reproduction decision
      const eng = Object.fromEntries(t.decisions.engines.map((e: { step: string; ran: boolean; status: string }) => [e.step, e.ran ? e.status : "not_run"]));
      expect(eng).toMatchObject({ analyze_structure: "succeeded", challenge_leads: "succeeded", specialist_reproduce: "succeeded", foundry_validate: "succeeded", slither_scan: "not_run", apex_shadow: "not_run", specialist_review: "not_run" });
      expect(t.decisions.continuations).toMatchObject([{ decision_id: decisionId, leads: reproducible.length, by: "owner" }]); expect(t.decisions.predictions_recorded).toBe(0);
      record.push({ lead_id: l.id, contract: l.contract, function: l.fn, class: l.cls, known_answer: /Vuln$/.test(l.contract) ? "vulnerable" : "safe", challenge: t.challenge.map((e: { outcome: string }) => e.outcome), reproduction: forge, reproduction_notes: before.reproduction.evaluations.map((e: { text?: string }) => String(e.text ?? "")), verdict, standing: t.standing });
    }
    await app.close();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = (await brainView(db.pool)) as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stage = (key: string) => b.stages.find((s: any) => s.key === key);
    expect(stage("adjudication").records).toBe(leads.length);
    expect(b.summary.learned.improvements_measured).toBe(0);
    // engine calibration reads the same stored rows: the structural engine's leads and the owner's verdicts on them, per class, with no rate
    const cal = b.engine_calibration; const structural = cal.profiles.find((p: any) => p.id === "structural");
    expect(structural.production.leads).toBeGreaterThanOrEqual(leads.length); expect(structural.production.adjudicated).toBeGreaterThanOrEqual(leads.length);
    const ac = structural.by_class.find((c: any) => c.class === "access-control");
    expect(ac.adjudicated.confirmed).toBeGreaterThanOrEqual(1); expect(ac.reliability).toBe("NOT MEASURED"); expect(ac.reliability_missing.join(" ")).toMatch(/n = \d+ < 30/);
    expect(cal.reliability.measured).toBe(0); expect(cal.router).toMatchObject({ version: "brain-engine-router/1", learned: false });
    // the Brain's own hypotheses are read from the same stored models; they are questions, never leads, and writing none of them changes a count
    const bh = b.brain_hypotheses; const leadsBefore = Number((await db.ownerPool.query("SELECT count(*)::int AS n FROM hypotheses")).rows[0].n);
    expect(bh).toMatchObject({ version: "brain-hypotheses/1", tested: 0, counted_as_discoveries: 0, stored_as_leads: 0 });
    expect(bh.investigations_read).toBeGreaterThanOrEqual(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(bh.investigations.every((i: any) => i.available === true && typeof i.model_sha256 === "string")).toBe(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const own = bh.investigations.flatMap((i: any) => i.hypotheses); expect(bh.generated).toBe(own.length);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const h of own as any[]) { expect(h.status).toBe("untested"); expect(h.confidence.value).toBe("NOT CALIBRATED"); expect(Array.isArray(h.engine_leads_on_these_functions)).toBe(true); }
    expect(Number((await db.ownerPool.query("SELECT count(*)::int AS n FROM hypotheses")).rows[0].n)).toBe(leadsBefore);
    expect(cal.cross_engine.functions_with_leads).toBeGreaterThanOrEqual(leads.length); expect(cal.cross_engine.cross_family_agreement).toBe(0);
    const tr = (await leadTrace(db.pool, leads[0]!.id)) as any;
    expect(tr.independent_checks.find((c: any) => c.engine === "challenge")).toMatchObject({ relation: "same-family" }); expect(tr.independent_checks.find((c: any) => c.engine === "foundry")).toMatchObject({ relation: "cross-family" });
    expect(tr.cross_engine_in_this_investigation.by_one_engine).toEqual([{ engine: "structural", functions: leads.length }]);
    if (process.env["TRUTH_LOOP_OUT"]) {
      mkdirSync(process.env["TRUTH_LOOP_OUT"], { recursive: true });
      writeFileSync(join(process.env["TRUTH_LOOP_OUT"], "truth-loop.json"), JSON.stringify({ investigation_id: runId, commit: fx.commitSha, decision_id: decisionId, tools_image: haveTools ? "verified local image (forge, pinned)" : "none: reproduction abstained",
        tables: "production migrations only; research_effort, research_decisions, hypothesis_outcomes absent", leads: record, contracts_with_no_lead: ["AcVuln", "AcSafe", "UcVuln", "UcSafe"].filter((n) => !leads.some((l) => l.contract === n)), standings: b.standings,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stages: b.stages.map((s: any) => ({ key: s.key, status: s.status, records: s.records, counts: s.counts })), learned: b.summary.learned }, null, 1) + "\n");
    }
    if (haveTools) {
      // the known answers: every reproducible lead in a vulnerable fixture is supported by execution; none in a safe fixture is
      const by = (contract: string) => record.filter((r) => r["contract"] === contract && evidenceClasses.has(String(r["class"])));
      for (const v of ["AcVuln", "UcVuln"]) { expect(by(v).length, `${v} has a reproducible lead`).toBeGreaterThan(0); expect(by(v).some((r) => (r["reproduction"] as string[]).includes("supports")), `${v} reproduces`).toBe(true); }
      // the safe twins: no lead may stand as confirmed or reproduced (here the structural stage raises none at all)
      for (const s of ["AcSafe", "UcSafe"]) expect(by(s).some((r) => (r["reproduction"] as string[]).includes("supports")), `${s} must not reproduce`).toBe(false);
    }
  });
});
