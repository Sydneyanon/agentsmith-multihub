import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "../engine/tools/tool-host/register.js";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun, processAcquireRepositoryStep } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ANALYZE_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY, SLITHER_STEP_KEY } from "../analysis/solidity/keys.js";
import { buildDossier, renderDossierMarkdown } from "../analysis/solidity/pipeline.js";
import { FINDING_TIER_RULE, TIER_ORDER } from "../analysis/solidity/findings.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { fakeTools } from "../engine/tools/testing/fake-tools.js";
import { ResearchStore } from "../research-state.js";
import { WorkflowWorker } from "../worker.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Step 4, workstream B, over real Postgres: one repository_research run with the structural specialists, the pinned-Slither stage (the
 * stand-in printing the RECORDED real Slither 0.11.3 output for eval/dev/contracts) and the execution validators; then the integrated
 * investigation records: tiers by the stated rules, cross-engine links, challenges, independence and traceability, in the dossier and
 * through GET /v1/research/snapshots/:id/investigations.
 */
vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");
const TOKEN = randomBytes(36).toString("base64url");

describe.skipIf(skipIntegration)("integrated investigation records: tiers, links, challenges, traceability (real Postgres)", () => {
  let db: TestDatabase; let fx: GitFixture; let cleanup: () => void = () => undefined;
  let snapshotId = ""; let dossier: Awaited<ReturnType<typeof buildDossier>>;
  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase();
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vaults" });
    const t = fakeTools("ok"); cleanup = t.cleanup;
    const env = { SLITHER_SCAN_ENABLED: "true", AGENTSMITH_SLITHER_BIN: t.slither, AGENTSMITH_SOLC_BIN: t.solc };
    const { runId } = await createRepositoryResearchRun(db.pool, { repository: "acme/vaults", ref: "main" }, "operator", { structuralAnalysis: true, slitherScan: true });
    const worker = new WorkflowWorker(db.pool, "findings-chain", 120, 3); const ctx = { pool: db.pool, worker, workerId: "findings-chain", heartbeatMs: 40, env };
    await processAcquireRepositoryStep({ pool: db.pool, worker, workerId: "findings-chain", source: new FakeSource(fx) }, (await worker.claimNext([ACQUIRE_STEP_KEY], runId))!);
    for (const key of [ANALYZE_STEP_KEY, SLITHER_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY]) expect(await dispatchAnalysisStep(ctx, (await worker.claimNext([key], runId))!)).toBe(true);
    snapshotId = (await db.pool.query("SELECT output->>'snapshot_id' AS s FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, ACQUIRE_STEP_KEY])).rows[0].s;
    dossier = await buildDossier(db.pool, new ResearchStore(db.pool), snapshotId);
  });
  afterAll(async () => { fx?.cleanup(); cleanup(); await db?.drop(); });

  it("every investigation has exactly one tier, decided by the stated rule; counts add up", () => {
    const f = dossier.findings;
    expect(f.summary.rule).toBe(FINDING_TIER_RULE);
    expect(f.investigations.length).toBe(dossier.investigations.length);
    expect(f.summary.investigations).toBe(dossier.investigation_summary.investigations);
    expect(Object.values(f.summary.by_tier).reduce((a, b) => a + b, 0)).toBe(f.investigations.length);
    expect(Object.values(f.summary.hypotheses_by_tier).reduce((a, b) => a + b, 0)).toBe(dossier.investigation_summary.hypotheses);
    for (const r of f.investigations) { expect(TIER_ORDER).toContain(r.tier); expect(r.tier_decision.rule).toBe(FINDING_TIER_RULE); expect(r.record_sha256).toMatch(/^[0-9a-f]{64}$/); }
    // no template round ran: nothing is reproduced, and no tier is better than its evidence
    expect(f.summary.by_tier.reproduced).toBe(0);
  });

  it("SUPPORTED needs a cross-family support of the whole investigation; parser-family agreement on a structural lead is corroboration only", () => {
    const f = dossier.findings;
    for (const r of f.investigations.filter((x) => x.tier === "supported")) {
      expect(r.evaluations.some((e) => e.outcome === "supports" && e.relation_to_investigation === "cross-family")).toBe(true);
      expect(r.evaluations.some((e) => e.outcome === "weakens" || e.outcome === "contradicts")).toBe(false);
    }
    const structuralOnly = f.investigations.filter((r) => r.hypotheses.every((h) => h.generator.startsWith("solidity-structural-specialists@")));
    expect(structuralOnly.length).toBeGreaterThan(0);
    for (const r of structuralOnly) expect(["supported", "reproduced"]).not.toContain(r.tier); // the validators share the parser family
    const corroborated = structuralOnly.filter((r) => r.evaluations.some((e) => e.outcome === "supports"));
    for (const r of corroborated) { expect(r.tier).toBe("inconclusive"); expect(r.tier_decision.corroboration_only.length).toBeGreaterThan(0); }
    const weakened = f.investigations.filter((r) => r.tier === "weakened");
    for (const r of weakened) expect(r.evaluations.some((e) => e.outcome === "weakens" || e.outcome === "contradicts")).toBe(true); // contradicts: the existing reentrancy validator's executed counterexample
    const hyp = f.investigations.filter((r) => r.tier === "hypothesis");
    for (const r of hyp) expect(r.evaluations.every((e) => e.relation === "abstention")).toBe(true);
  });

  it("cross-engine links and challenges: same lead key, validator effects with independence, Slither/structural cross-checks, template applicability", () => {
    const f = dossier.findings;
    const all = f.investigations.flatMap((r) => r.challenges);
    expect(all.length).toBeGreaterThan(0);
    // every hypothesis lists the execution validators, template reproduction and the other static producer's cross-check
    for (const r of f.investigations) for (const h of r.hypotheses) {
      const mine = r.challenges.filter((c) => c.hypothesis_id === h.hypothesis_id);
      expect(mine.some((c) => /execution|validator|challenge/.test(c.challenger))).toBe(true);
      expect(mine.some((c) => c.challenger.startsWith("template reproduction"))).toBe(true);
      expect(mine.some((c) => c.kind === "cross_check")).toBe(true);
      for (const c of mine.filter((x) => x.kind === "cross_check")) expect(c.counts_for_tier).toBe(false); // generation is never validation
    }
    // template reproduction did not run: it is "not_run" where a template applies and "not_applicable" elsewhere
    for (const r of f.investigations) for (const c of r.challenges.filter((x) => x.challenger.startsWith("template reproduction"))) expect(c.status).toBe(["access-control", "unchecked-call"].includes(r.class ?? "") ? "not_run" : "not_applicable");
    const evalLinks = f.investigations.flatMap((r) => r.links.filter((l) => l.kind === "evaluation"));
    expect(evalLinks.length).toBeGreaterThan(0);
    for (const l of evalLinks) expect(["corroborated", "weakened", "contradicted", "left_inconclusive"]).toContain(l.effect);
    const slitherOnStructural = f.investigations.flatMap((r) => r.challenges.filter((c) => c.challenger.startsWith("slither detections")));
    expect(slitherOnStructural.length).toBeGreaterThan(0);
    for (const c of slitherOnStructural) expect(["same_issue", "detected_related", "no_detection", "not_checked"]).toContain(c.outcome);
    const shared = f.investigations.filter((r) => r.links.some((l) => l.kind === "same_lead_key"));
    for (const r of shared) expect(r.links.find((l) => l.kind === "same_lead_key")!.independence).toBe("cross-family");
  });

  it("traceability: anchors with blob and excerpt hashes that are the stored spans, evidence records with input hashes, tool records", async () => {
    for (const r of dossier.findings.investigations) {
      expect(r.traceability.snapshot).toMatchObject({ id: snapshotId, repository: "acme/vaults" });
      expect(r.traceability.anchors.length).toBeGreaterThan(0);
      for (const a of r.traceability.anchors) {
        const s = (await db.ownerPool.query("SELECT path, line_start, line_end, blob_sha256, excerpt_sha256, verify_evidence_span(id) AS ok FROM evidence_spans WHERE id = $1", [a.span_id])).rows[0];
        expect(s).toMatchObject({ path: a.path, line_start: a.line_start, line_end: a.line_end, blob_sha256: a.blob_sha256, excerpt_sha256: a.excerpt_sha256, ok: "ok" });
      }
      for (const e of r.traceability.evidence_records) expect(e.input_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(r.traceability.reproducible_test).toBeNull();
      if (r.hypotheses.some((h) => h.generator.startsWith("slither@"))) expect(r.traceability.tools.find((t) => t.engine === "slither")).toMatchObject({ name: "slither", version: "0.11.3" });
    }
    expect(renderDossierMarkdown(dossier)).toMatch(/## Investigations by finding tier[\s\S]*agentsmith-finding-tier\/1/);
  });

  it("is deterministic: rebuilding gives the same tiers, records and dossier hash", async () => {
    const again = await buildDossier(db.pool, new ResearchStore(db.pool), snapshotId);
    expect(again.content_sha256).toBe(dossier.content_sha256);
    expect(again.findings.investigations.map((r) => r.record_sha256)).toEqual(dossier.findings.investigations.map((r) => r.record_sha256));
  });
  it("is served by the API, filterable by tier, and identical to the dossier's records", async () => {
    const app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }) });
    await app.ready();
    try {
      const get = (q = "") => app.inject({ method: "GET", url: `/v1/research/snapshots/${snapshotId}/investigations${q}`, headers: { authorization: `Bearer ${TOKEN}` } });
      const all = (await get()).json();
      expect(all.summary.by_tier).toEqual(dossier.findings.summary.by_tier);
      expect(all.items.map((r: { record_sha256: string }) => r.record_sha256)).toEqual(dossier.findings.investigations.map((r) => r.record_sha256));
      const inc = (await get("?tier=inconclusive")).json();
      expect(inc.items.every((r: { tier: string }) => r.tier === "inconclusive")).toBe(true);
      expect((await get("?tier=confirmed")).statusCode).toBe(400); // no such tier exists
      expect((await app.inject({ method: "GET", url: `/v1/research/snapshots/${snapshotId}/investigations` })).statusCode).toBe(401);
    } finally { await app.close(); }
  });

});
