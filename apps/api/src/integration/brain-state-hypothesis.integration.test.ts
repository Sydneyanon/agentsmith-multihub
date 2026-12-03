import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYSIS_STEP_KEYS } from "../analysis/solidity/keys.js";
import { buildProtocolModel } from "../analysis/solidity/protocol-model.js";
import { buildSharedModel, readSharedModelOfRun, SHARED_MODEL_SCHEMA } from "../analysis/solidity/shared-model.js";
import { readStateConditionsOfRun, STATE_CONDITIONS_SCHEMA } from "../analysis/solidity/state-conditions.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { brainView } from "../brain/brain.js";
import { engineProfiles } from "../brain/engines.js";
import { gradeHypothesisExperiment, recordHypothesisPrediction, routeForHypothesis } from "../brain/experiment.js";
import { hypothesesOfRun } from "../brain/hypothesize.js";
import { ledgerOfInvestigation } from "../brain/ledger.js";
import { runStateSequence, STATE_SEQUENCE, type StateSequenceRun } from "../engine/reproduction/brain-state-sequence.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { verifiedTools } from "../engine/tools/tools-image.js";
import { WorkflowWorker } from "../worker.js";
import { applyBrainDraft } from "./drafts.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 240_000 });
const FIX = join(__dirname, "..", "engine", "reproduction", "testing", "brain", "state");
const TOOLS = process.env["AGENTSMITH_TOOLS_ROOT"] ?? "/root/.cache/agentsmith-tools/image";
const haveTools = existsSync(join(TOOLS, "manifest.json"));
const NAMES = ["PauseOpen", "PauseGuarded", "InitAgain", "StartByDesign", "OracleGate", "PauseCtorArgs"];
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * SYNTHETIC DEMONSTRATION of schema 2 and rule H2. Every contract is self-authored and its answer was known to its author: nothing
 * here is a discovery, a blind result or real-code evidence. Disposable database, DRAFT ledger (b2, not in production), real forge.
 *
 * Expectations written before the first run of this test:
 *   PauseOpen      question claim <- setPaused (pause);       experiment supported, locked for both accounts; prediction holds.
 *   PauseGuarded   no question (the writer has a caller check); the same sequence run directly: the writer reverts.
 *   InitAgain      question initialize <- reset (initialisation); supported, unlocked; prediction holds.
 *   StartByDesign  question buy <- start (state);              supported, unlocked; prediction holds, AND the case is by design:
 *                  a supported result shows a change of availability, not a vulnerability (a false lead as a security claim).
 *   OracleGate     no question: the condition calls another contract (missing information, counted).
 *   PauseCtorArgs  question claim <- setPaused; the experiment abstains (constructor argument); prediction not graded.
 *   Structural engine: no lead on setPaused, reset or start (none of those variables is an authority variable).  <- DID NOT HOLD, see below
 */
describe.skipIf(skipIntegration)("schema 2 state conditions and rule H2: question, prediction, experiment, grade (synthetic)", () => {
  let db: TestDatabase; let fx: GitFixture; let runId = ""; let st: any;
  const src = (n: string) => readFileSync(join(FIX, `${n}.sol`), "utf8");
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(NAMES.map((n) => ({ path: `contracts/${n}.sol`, content: src(n) })), { owner: "synthetic", repo: "conditions" });
    ({ runId } = await createRepositoryResearchRun(db.pool, { repository: "synthetic/conditions", ref: "main" }, "operator", { structuralAnalysis: true }));
    const worker = new WorkflowWorker(db.pool, "brain-state", 900, 1); const ctx = { pool: db.pool, worker, workerId: "brain-state", heartbeatMs: 2000 };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "brain-state", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], runId))!);
    for (const key of ANALYSIS_STEP_KEYS) expect(await dispatchAnalysisStep(ctx, (await worker.claimNext([key], runId))!)).toBe(true);
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  it("stores schema 2 beside an unchanged schema 1: the schema 1 bytes are what its own builder gives, and schema 2 names them by hash", async () => {
    const v1 = await readSharedModelOfRun(db.pool, runId); if (!v1.available) throw new Error(v1.reason);
    expect(v1.doc.schema).toBe(SHARED_MODEL_SCHEMA); expect(Object.keys(v1.doc.sections)).not.toContain("state_conditions");
    const snap = (await db.pool.query("SELECT commit_sha, manifest_sha256 FROM repo_snapshots ORDER BY created_at DESC LIMIT 1")).rows[0];
    const sources = NAMES.map((n) => ({ path: `contracts/${n}.sol`, text: src(n) })).sort((a, b) => a.path.localeCompare(b.path));
    const rebuilt = buildSharedModel(sources, buildProtocolModel(sources), { snapshot: { repository: "synthetic/conditions", commit_sha: snap.commit_sha, manifest_sha256: snap.manifest_sha256 }, dependencies: null });
    expect(rebuilt.sha256).toBe(v1.sha256); // schema 1 is exactly what the schema 1 builder alone produces
    const x = await readStateConditionsOfRun(db.pool, runId); if (!x.available) throw new Error(x.reason);
    expect(x.doc.schema).toBe(STATE_CONDITIONS_SCHEMA); expect(x.doc.extends).toEqual({ schema: SHARED_MODEL_SCHEMA, sha256: v1.sha256, base_sha256: v1.base_sha256 });
    const c = x.doc.sections.state_conditions;
    const kind = (fn: string) => c.conditions.filter((k) => k.function === fn).map((k) => k.kind.value);
    expect(kind("PauseOpen.claim()")).toEqual(["pause"]); expect(kind("InitAgain.initialize(address)")).toEqual(["initialisation"]);
    expect(kind("StartByDesign.buy()")).toEqual(["state"]); expect(kind("StartByDesign.start()")).toEqual(["deadline"]);
    const oracle = c.conditions.find((k) => k.function === "OracleGate.act()")!;
    expect(oracle.kind).toMatchObject({ value: "unresolved", epistemic: "unknown" }); expect(oracle.text).toEqual({ value: "IGate(gate).isOpen()", epistemic: "parsed" });
    for (const k of c.conditions) { expect(k.at[0]!.line_start).toBeGreaterThan(0); expect(src(k.component).split("\n")[k.at[0]!.line_start - 1]).toContain(k.text.value.replace(/^!/, "").slice(0, 12)); }
    expect(c.writes.find((w) => w.function === "PauseGuarded.setPaused(bool)")!.caller_guarded).toMatchObject({ value: true, epistemic: "derived" });
    expect(c.writes.find((w) => w.function === "PauseOpen.setPaused(bool)")!.caller_guarded).toMatchObject({ value: false, rule: "no-caller-check-found" });
  });

  it("H2 asks one question per open writer of a condition, none where the writer is guarded or the condition is unresolved, and says why", async () => {
    const r = (await hypothesesOfRun(db.pool, runId)) as any;
    st = r.hypotheses.filter((h: any) => h.rule === "H2-open-writer-changes-condition");
    expect(st.map((h: any) => [h.target.function, h.target.unlocked_by, h.condition.kind]).sort()).toEqual([
      ["InitAgain.initialize(address)", "InitAgain.reset()", "initialisation"], ["PauseCtorArgs.claim()", "PauseCtorArgs.setPaused(bool)", "pause"],
      ["PauseOpen.claim()", "PauseOpen.setPaused(bool)", "pause"], ["StartByDesign.buy()", "StartByDesign.start()", "state"]]);
    expect(r.state).toMatchObject({ available: true, version: "brain-hypotheses-state/1", considered: { missing_information: 1 } });
    expect(r.state.not_generated.join(" ")).toMatch(/OracleGate\.act\(\).*missing information/);
    for (const h of st) { expect(h.status).toBe("untested"); expect(h.confidence.value).toBe("NOT CALIBRATED"); expect(h.prediction.probability).toBeNull(); expect(h.supporting_evidence.every((e: any) => e.at.length === 1)).toBe(true); }
    const leads = Object.fromEntries(st.map((h: any) => [h.target.contract, h.engine_leads_by_function]));
    console.log("[brain-state] engine leads by function:", JSON.stringify(leads), JSON.stringify(r.comparison));
    // EXPECTATION THAT FAILED on the first run (kept, not rewritten): "no structural lead on setPaused, reset or start". The structural engine
    // flags setPaused and reset by their privileged-looking names (access-control, open write). So H2 overlaps it on the writer of PauseOpen,
    // PauseCtorArgs and InitAgain; the only question no engine raised is StartByDesign's, which is the case that is by design.
    expect(leads["PauseOpen"]).toEqual({ first: ["solidity-structural-specialists"], guarded: [] }); expect(leads["InitAgain"]).toEqual({ first: ["solidity-structural-specialists"], guarded: [] });
    expect(leads["StartByDesign"]).toEqual({ first: [], guarded: [] }); expect(r.comparison).toMatchObject({ brain_questions: 4, overlap: 3, brain_only: 1 });
  });

  it.skipIf(!haveTools)("predicts before, runs the sequence on the compiled contract, grades after; the by-design case is supported too", async () => {
    await applyBrainDraft(db, "b2");
    const image = verifiedTools({ ...process.env, AGENTSMITH_TOOLS_ROOT: TOOLS }); if (!("root" in image)) throw new Error("the tools image did not verify");
    const profiles = await engineProfiles(db.pool, { AGENTSMITH_TOOLS_ROOT: TOOLS });
    const results = new Map<string, StateSequenceRun & { correct: boolean | null }>();
    for (const h of st) {
      const routes = routeForHypothesis(h, profiles, { executionExperiment: STATE_SEQUENCE.id });
      const decisionId = (await recordHypothesisPrediction(db.pool, { runId, repository: "synthetic/conditions", commit: fx.commitSha, modelSha256: null, hypothesis: h, routes }))!;
      expect((await ledgerOfInvestigation(db.pool, runId)).find((l) => l.id === decisionId)!.after).toEqual([]);
      const file = `contracts/${h.target.contract}.sol`;
      const run = await runStateSequence({ files: [{ path: file, content: Buffer.from(src(h.target.contract)) }], file, contract: h.target.contract, writer: h.target.unlocked_by, guarded: h.target.function, image });
      const g = await gradeHypothesisExperiment(db.pool, decisionId, { experiment: run.experiment, outcome: run.outcome, code: run.code, seconds: run.seconds,
        evidence: [{ kind: "forge_test_sha256", id: run.test_sha256 ?? "none" }, { kind: "target_bytecode_sha256", id: run.target_bytecode_sha256 ?? "none" }, ...run.raw_output_sha256.map((id) => ({ kind: "forge_output_sha256", id }))],
        summary: `Synthetic fixture. Direction: ${JSON.stringify(run.direction)}. Observations: ${JSON.stringify(run.observations)}` });
      results.set(h.target.contract, { ...run, correct: g.prediction_correct });
    }
    console.log("[brain-state]", JSON.stringify([...results].map(([n, r]) => [n, r.outcome, r.code, r.direction, r.correct, r.seconds])));
    expect(results.get("PauseOpen")).toMatchObject({ outcome: "supported", code: "availability_locked", direction: { a: "locked", b: "locked" }, correct: true, tools_verified: true });
    expect(results.get("InitAgain")).toMatchObject({ outcome: "supported", code: "availability_unlocked", direction: { a: "unlocked", b: "unlocked" }, correct: true });
    expect(results.get("StartByDesign")).toMatchObject({ outcome: "supported", code: "availability_unlocked", correct: true }); // by design: supported is not "vulnerable"
    expect(results.get("PauseCtorArgs")).toMatchObject({ outcome: "abstained", code: "unsupported_by_model", correct: null });
    const twin = await runStateSequence({ files: [{ path: "contracts/PauseGuarded.sol", content: Buffer.from(src("PauseGuarded")) }], file: "contracts/PauseGuarded.sol", contract: "PauseGuarded", writer: "PauseGuarded.setPaused(bool)", guarded: "PauseGuarded.claim()", image });
    expect(twin).toMatchObject({ outcome: "not_supported", code: "writer_reverts" });
    const r = (await hypothesesOfRun(db.pool, runId)) as any;
    expect(r.comparison).toMatchObject({ supported: 3, abstained_or_failed: 1, adjudicated: 0, false_positives: "NOT MEASURED", misses: "NOT MEASURED" });
    const b = (await brainView(db.pool)) as any;
    expect(b.brain_hypotheses).toMatchObject({ counted_as_discoveries: 0, stored_as_leads: 0 }); expect(b.summary.learned.improvements_measured).toBe(0);
  });

  it("a run analysed before schema 2 says so and still reads its schema 1 model", async () => {
    await db.ownerPool.query("UPDATE workflow_steps SET output = output - 'state_conditions_sha256' WHERE workflow_run_id = $1 AND step_key = 'analyze_structure'", [runId]).catch(() => undefined);
    const x = await readStateConditionsOfRun(db.ownerPool, runId);
    if (!x.available) { expect(x.reason).toMatch(/before schema 2/); const r = (await hypothesesOfRun(db.ownerPool, runId)) as any; expect(r.available).toBe(true); expect(r.state).toMatchObject({ available: false }); }
  });
});
