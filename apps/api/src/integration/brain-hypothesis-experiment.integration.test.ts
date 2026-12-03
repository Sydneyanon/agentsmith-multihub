import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYSIS_STEP_KEYS } from "../analysis/solidity/keys.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { brainView } from "../brain/brain.js";
import { engineProfiles } from "../brain/engines.js";
import { gradeHypothesisExperiment, recordHypothesisPrediction, routeForHypothesis } from "../brain/experiment.js";
import { hypothesesOfRun, type BrainHypothesis } from "../brain/hypothesize.js";
import { ledgerOfInvestigation } from "../brain/ledger.js";
import { runTwoCall, TWO_CALL, type TwoCallRun } from "../engine/reproduction/brain-two-call.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { verifiedTools } from "../engine/tools/tools-image.js";
import { WorkflowWorker } from "../worker.js";
import { applyBrainDraft } from "./drafts.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 240_000 });
const FIX = join(__dirname, "..", "engine", "reproduction", "testing", "brain");
const TOOLS = process.env["AGENTSMITH_TOOLS_ROOT"] ?? "/root/.cache/agentsmith-tools/image";
const haveTools = existsSync(join(TOOLS, "manifest.json"));
const NAMES = ["GateOpen", "GateLeave", "GateOwnerOnly"];
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * SYNTHETIC DEMONSTRATION. The three contracts are self-authored and their answers are known to their author, so nothing here is an
 * independent discovery, a blind evaluation or a result on real code. What it shows is the path working end to end on a disposable
 * database with the DRAFT ledger (b2, not in production): the Brain reads the stored model, asks its own question, the prediction is
 * stored before the experiment, the experiment runs a real forge test on the compiled contract, and the prediction is graded after.
 *
 * Expectations written before the first run of this test:
 *   GateOpen      one question (sweep <- register); the experiment supports it; the prediction holds.
 *   GateLeave     one question (sweep <- leave);    the experiment does not support it; the prediction does NOT hold (a false alarm of the rule).
 *   GateOwnerOnly no question (the writer is restricted): the Brain abstains.
 */
describe.skipIf(skipIntegration)("the Brain's own hypothesis, predicted before and graded after a two-call experiment (synthetic, draft ledger)", () => {
  let db: TestDatabase; let fx: GitFixture; let runId = ""; let hyps: Array<BrainHypothesis & { experiment: any }> = [];
  const src = (n: string) => readFileSync(join(FIX, `${n}.sol`), "utf8");
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(NAMES.map((n) => ({ path: `contracts/${n}.sol`, content: src(n) })), { owner: "synthetic", repo: "gates" });
    ({ runId } = await createRepositoryResearchRun(db.pool, { repository: "synthetic/gates", ref: "main" }, "operator", { structuralAnalysis: true }));
    const worker = new WorkflowWorker(db.pool, "brain-exp", 900, 1); const ctx = { pool: db.pool, worker, workerId: "brain-exp", heartbeatMs: 2000 };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "brain-exp", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], runId))!);
    for (const key of ANALYSIS_STEP_KEYS) expect(await dispatchAnalysisStep(ctx, (await worker.claimNext([key], runId))!)).toBe(true);
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  it("asks its own questions from the stored model: one per openly writable gate, none where the writer is restricted", async () => {
    const r = (await hypothesesOfRun(db.pool, runId)) as any;
    expect(r.available).toBe(true); expect(r.model_sha256).toMatch(/^[0-9a-f]{64}$/);
    hyps = r.hypotheses;
    expect(hyps.map((h) => [h.target.function, h.target.unlocked_by]).sort()).toEqual([["GateLeave.sweep(address)", "GateLeave.leave()"], ["GateOpen.sweep(address)", "GateOpen.register()"]]);
    expect(hyps.every((h) => h.experiment === null && h.status === "untested")).toBe(true); // no ledger, nothing tested, nothing claimed
    expect(r.comparison).toMatchObject({ brain_questions: 2, tested: 0, untested: 2, adjudicated: 0, false_positives: "NOT MEASURED", misses: "NOT MEASURED" });
    expect(r.comparison.overlap + r.comparison.brain_only).toBe(2);
    // what the structural engine raised here is the FIRST function of each pair (an open write to an authority variable), identically for
    // both contracts; it raised nothing on the guarded function. The Brain's question adds the second step, which is what the experiment tests.
    for (const h of hyps as any[]) expect(h.engine_leads_by_function).toEqual({ first: ["solidity-structural-specialists"], guarded: [] });
    console.log("[brain-experiment] engine leads on the questioned functions:", JSON.stringify(hyps.map((h) => [h.target.function, h.engine_leads_on_these_functions])), JSON.stringify(r.comparison));
  });

  it("selects engines for a hypothesis by fixed rules, and refuses to call a same-family engine an independent check", async () => {
    const profiles = await engineProfiles(db.pool, { AGENTSMITH_TOOLS_ROOT: TOOLS });
    const none = routeForHypothesis(hyps[0]!, profiles, { executionExperiment: null });
    expect(none.find((r) => r.engine === "foundry")).toMatchObject({ selected: false, rule: "Q3" });
    for (const id of ["structural", "challenge", "weirdness"]) expect(none.find((r) => r.engine === id)).toMatchObject({ selected: false, rule: "Q1", relation: "same-family" });
    expect(none.find((r) => r.engine === "apex")).toMatchObject({ selected: false, relation: "unknown-family" });
    expect(none.every((r) => r.reason.length > 10)).toBe(true); expect(none.map((r) => r.engine).sort()).toEqual(profiles.map((p) => p.id).sort()); // every engine has a recorded reason
  });

  it.skipIf(!haveTools)("stores the prediction before the experiment, runs it on the compiled contract, and grades it after: one prediction holds and one does not", async () => {
    await applyBrainDraft(db, "b2");
    const image = verifiedTools({ ...process.env, AGENTSMITH_TOOLS_ROOT: TOOLS }); if (!("root" in image)) throw new Error("the tools image did not verify"); const profiles = await engineProfiles(db.pool, { AGENTSMITH_TOOLS_ROOT: TOOLS });
    const model = ((await hypothesesOfRun(db.pool, runId)) as any).model_sha256 as string;
    const results = new Map<string, TwoCallRun>();
    for (const h of hyps) {
      const routes = routeForHypothesis(h, profiles, { executionExperiment: TWO_CALL.id });
      const decisionId = (await recordHypothesisPrediction(db.pool, { runId, repository: "synthetic/gates", commit: fx.commitSha, modelSha256: model, hypothesis: h, routes }))!;
      // BEFORE: the prediction is on record and no outcome exists
      const before = (await ledgerOfInvestigation(db.pool, runId)).find((l) => l.id === decisionId)!;
      expect(before.before.prediction).toEqual(h.prediction); expect(before.before.prediction!.probability).toBeNull(); expect(before.after).toEqual([]);
      expect(before.before.options.filter((o) => o.kind === "engine").length).toBe(profiles.length);
      const file = h.supporting_evidence[1]!.at[0]!.file; const name = h.target.contract;
      const run = await runTwoCall({ files: [{ path: file, content: Buffer.from(src(name)) }], file, contract: name, first: h.target.unlocked_by, guarded: h.target.function, image });
      results.set(name, run);
      const graded = await gradeHypothesisExperiment(db.pool, decisionId, { experiment: run.experiment, outcome: run.outcome, code: run.code, seconds: run.seconds,
        evidence: [{ kind: "forge_test_sha256", id: run.test_sha256 ?? "none" }, { kind: "target_bytecode_sha256", id: run.target_bytecode_sha256 ?? "none" }, ...run.raw_output_sha256.map((id) => ({ kind: "forge_output_sha256", id }))],
        summary: `Synthetic fixture. Observations: ${JSON.stringify(run.observations)}` });
      const after = (await ledgerOfInvestigation(db.pool, runId)).find((l) => l.id === decisionId)!;
      expect(after.before.prediction).toEqual(h.prediction); // unchanged by the outcome
      expect(after.after).toHaveLength(1); expect(after.after[0]!.prediction_correct).toBe(graded.prediction_correct); expect(after.after[0]!.explanation).toBeNull();
      // ADVERSARIAL: the result cannot be stored twice, and the stored prediction cannot be rewritten to fit it
      await expect(gradeHypothesisExperiment(db.pool, decisionId, { experiment: "x", outcome: "supported", code: "again", seconds: 0, evidence: [], summary: "second result" })).rejects.toThrow();
      await expect(db.ownerPool.query("UPDATE brain_decisions SET prediction = jsonb_set(prediction, '{statement}', '\"it does not unlock\"') WHERE id = $1", [decisionId])).rejects.toThrow();
    }
    const open = results.get("GateOpen")!, leave = results.get("GateLeave")!;
    console.log("[brain-experiment]", JSON.stringify([...results].map(([n, r]) => [n, r.outcome, r.code, r.observations, r.seconds, r.test_sha256?.slice(0, 12), r.tools_verified])));
    expect(open).toMatchObject({ outcome: "supported", code: "sequence_passes_the_guard", observations: { deployed: true, guard_blocks_alone: true, first_call_succeeds: true, guarded_call_succeeds_after: true } });
    expect(leave).toMatchObject({ outcome: "not_supported", code: "guarded_call_still_reverts", observations: { deployed: true, guard_blocks_alone: true, first_call_succeeds: true, guarded_call_succeeds_after: false } });
    expect(open.tools_verified).toBe(true); expect(open.target_bytecode_sha256).toMatch(/^[0-9a-f]{64}$/);
    // the corrected twin of GateOpen: the Brain asked nothing, and the same sequence run directly does not unlock (the first call reverts)
    const twin = await runTwoCall({ files: [{ path: "contracts/GateOwnerOnly.sol", content: Buffer.from(src("GateOwnerOnly")) }], file: "contracts/GateOwnerOnly.sol", contract: "GateOwnerOnly", first: "GateOwnerOnly.register(address)", guarded: "GateOwnerOnly.sweep(address)", image });
    expect(twin).toMatchObject({ outcome: "not_supported", code: "first_call_reverts" });

    // the Brain view reads it back: two tested, one prediction held and one did not, nothing counted as a discovery or a lead, nothing learned
    const r = (await hypothesesOfRun(db.pool, runId)) as any;
    expect(r.comparison).toMatchObject({ tested: 2, supported: 1, not_supported: 1, untested: 0, adjudicated: 0, false_positives: "NOT MEASURED" });
    expect(r.hypotheses.map((h: any) => h.experiment.prediction_correct).sort()).toEqual([false, true]);
    for (const h of r.hypotheses) expect(Date.parse(h.experiment.predicted_at)).toBeLessThan(Date.parse(h.experiment.result_at));
    const b = (await brainView(db.pool)) as any;
    expect(b.brain_hypotheses).toMatchObject({ generated: 2, tested: 2, counted_as_discoveries: 0, stored_as_leads: 0 });
    expect(b.summary.learned.improvements_measured).toBe(0);
    expect(b.ledger.decisions).toMatchObject({ predictions_recorded: 2 });
    expect(createHash("sha256").update(src("GateOpen")).digest("hex")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("a result that neither supports nor rejects grades nothing, and no result can be stored without a prior decision", async () => {
    expect(await gradeHypothesisExperiment(db.pool, null, { experiment: "x", outcome: "supported", code: "c", seconds: 1, evidence: [], summary: "no decision" })).toEqual({ outcome_id: null, prediction_correct: true });
    if (!haveTools) return;
    await expect(db.ownerPool.query("INSERT INTO brain_decision_outcomes (decision_id, kind, what_happened) VALUES (gen_random_uuid(), 'action_result', 'orphan')")).rejects.toThrow();
    const id = (await recordHypothesisPrediction(db.pool, { runId, modelSha256: null, hypothesis: { ...hyps[0]!, id: `${hyps[0]!.id}#abstain` }, routes: [{ engine: "foundry", selected: false, rule: "Q3", reason: "not available in this test", relation: "cross-family" }] }))!;
    expect(await gradeHypothesisExperiment(db.pool, id, { experiment: TWO_CALL.id, outcome: "abstained", code: "unsupported_by_model", seconds: 0, evidence: [], summary: "constructor takes arguments" })).toMatchObject({ prediction_correct: null });
    const l = (await ledgerOfInvestigation(db.pool, runId)).find((x) => x.id === id)!;
    expect(l.after[0]).toMatchObject({ prediction_correct: null, advanced_investigation: false });
  });
});
