import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYSIS_STEP_KEYS, ANALYZE_STEP_KEY, CHALLENGE_STEP_KEY } from "../analysis/solidity/keys.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { registerInvestigationRoutes } from "../mission/investigation.js";
import { WorkflowWorker } from "../worker.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");
const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

/** The hub's live investigation view and Review findings, over a real repository_research run of the dev contracts. */
describe.skipIf(skipIntegration)("GET /v1/research/runs/:id/investigation and /v1/review/findings (real pipeline, real Postgres)", () => {
  let db: TestDatabase; let fx: GitFixture; let app: FastifyInstance; let runId = "";
  const inv = async () => { const r = await app.inject({ method: "GET", url: `/v1/research/runs/${runId}/investigation`, headers: AUTH }); expect(r.statusCode).toBe(200); return r.json(); };

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vaults" });
    app = Fastify({ logger: false }); registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }));
    registerInvestigationRoutes(app, db.pool); await app.ready();
  });
  afterAll(async () => { await app?.close(); fx?.cleanup(); await db?.drop(); });

  it("requires the token; unknown or malformed ids are refused", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/review/findings" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/research/runs/not-a-uuid/investigation", headers: AUTH })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: "/v1/research/runs/00000000-0000-4000-8000-000000000000/investigation", headers: AUTH })).statusCode).toBe(404);
  });

  it("follows a run step by step: one step live at a time, then the code, the leads with their spans, the verdicts and the events", async () => {
    ({ runId } = await createRepositoryResearchRun(db.pool, { repository: "acme/vaults", ref: "main" }, "operator", { structuralAnalysis: true }));
    let v = await inv();
    expect(v.source).toBe("live"); expect(v.steps.map((s: { key: string }) => s.key)).toEqual([ACQUIRE_STEP_KEY, ...ANALYSIS_STEP_KEYS]);
    expect(v.steps.every((s: { status: string }) => s.status === "queued")).toBe(true); expect(v.files).toEqual([]); expect(v.leads).toEqual([]);

    const worker = new WorkflowWorker(db.pool, "inv-worker", 120, 3); const ctx = { pool: db.pool, worker, workerId: "inv-worker", heartbeatMs: 40 };
    const acq = (await worker.claimNext([ACQUIRE_STEP_KEY]))!;
    v = await inv(); // claimed and leased: this step is live, the others are not
    expect(v.steps.filter((s: { live: boolean }) => s.live).map((s: { key: string; worker: string }) => [s.key, s.worker])).toEqual([[ACQUIRE_STEP_KEY, "inv-worker"]]);
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "inv-worker", source: new FakeSource(fx) }, acq);
    v = await inv();
    expect(v.snapshot.sealed).toBe(true); expect(v.commit).toBe(fx.commitSha);
    expect(v.files.map((f: { path: string }) => f.path)).toEqual(readdirSync(corpus).sort().map((n) => `contracts/${n}`));
    expect(v.files.find((f: { path: string }) => f.path === "contracts/Bank.sol").text).toBe(readFileSync(join(corpus, "Bank.sol"), "utf8"));

    for (const key of ANALYSIS_STEP_KEYS) {
      const s = (await worker.claimNext([key]))!; expect(await dispatchAnalysisStep(ctx, s)).toBe(true);
      if (key === ANALYZE_STEP_KEY) { v = await inv(); expect(v.leads.length).toBeGreaterThan(5); expect(v.leads.every((l: { evals: unknown[] }) => l.evals.length === 0)).toBe(true); }
      if (key === CHALLENGE_STEP_KEY) { v = await inv(); expect(v.leads.some((l: { evals: unknown[] }) => l.evals.length > 0)).toBe(true); }
    }
    v = await inv();
    expect(v.run.status).toBe("succeeded"); expect(v.steps.every((s: { status: string; live: boolean }) => s.status === "succeeded" && !s.live)).toBe(true);
    const bad = v.leads.find((l: { function: string }) => l.function === "withdrawBad");
    expect(bad).toMatchObject({ class: "reentrancy", contract: "Bank", tier: "weakened" });
    expect(bad.spans.every((s: { path: string; a: number }) => s.path === "contracts/Bank.sol" && s.a > 0)).toBe(true);
    expect(bad.evals.map((e: { out: string }) => e.out)).toContain("weakens");
    expect(v.events.some((e: { kind: string }) => e.kind === "lead")).toBe(true); expect(v.events.some((e: { kind: string }) => e.kind === "weakens")).toBe(true);
    const at = v.events.map((e: { at: string }) => e.at); expect([...at].sort()).toEqual(at); // in recorded order
    expect(JSON.stringify(v)).not.toMatch(/token|password/i);
  });

  it("the Review findings list every investigation of the run, highest tier first, and say that human review is not available yet", async () => {
    const r = (await app.inject({ method: "GET", url: "/v1/review/findings", headers: AUTH })).json();
    expect(r.snapshots).toBe(1); expect(r.human_review.available).toBe(false);
    const rank: Record<string, number> = { reproduced: 0, supported: 1, inconclusive: 2, hypothesis: 3, weakened: 4 };
    const tiers = r.items.map((i: { tier: string }) => rank[i.tier]); expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
    expect(Object.values(r.by_tier as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(r.items.length);
    expect(r.items.find((i: { function: string }) => i.function === "withdrawBad").snapshot).toMatchObject({ repository: "acme/vaults", run_id: runId });
  });
});
