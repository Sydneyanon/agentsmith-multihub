import { randomBytes } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { registerBrainRoutes } from "../brain/brain.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";
import { ResearchFixture } from "./research-helpers.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

/** The Brain tab reads counts of stored rows and nothing else: every expectation below is a row this test wrote. */
describe.skipIf(skipIntegration)("GET /v1/brain over real Postgres (the truth loop, read-only)", () => {
  let db: TestDatabase; let app: FastifyInstance; let fx: ResearchFixture;
  const get = async () => { const r = await app.inject({ method: "GET", url: "/v1/brain", headers: AUTH }); expect(r.statusCode).toBe(200); return r.json(); };
  const stage = (b: any, key: string) => b.stages.find((s: any) => s.key === key);

  beforeAll(async () => {
    assertIntegrationConfigured();
    db = await migratedTestDatabase();
    fx = new ResearchFixture(db);
    app = Fastify({ logger: false });
    registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }));
    registerBrainRoutes(app, db.pool);
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("requires the operator token and has no write route", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/brain" })).statusCode).toBe(401);
    for (const method of ["POST", "PUT", "DELETE"] as const) expect((await app.inject({ method, url: "/v1/brain", headers: AUTH })).statusCode).toBe(404);
  });

  it("an empty database: every stage is dark, nothing fired, nothing is claimed as known, verified or learned", async () => {
    const b = await get();
    expect(b.stages.map((s: any) => [s.key, s.status, s.records, s.fired_24h])).toEqual([
      ["lead", "no_records", 0, 0], ["challenge", "no_records", 0, 0], ["reproduction", "not_operational", 0, 0], ["adjudication", "awaiting_outcomes", 0, 0], ["experience", "not_learning", 0, 0]]);
    expect(b.flow.every((f: any) => f.fired_24h === 0 && f.ever === 0)).toBe(true);
    expect(b.summary.verified.total).toBe(0); expect(b.summary.learned).toEqual({ lessons: 0, fed_back: 0 });
    expect(b.summary.wrong.missed_vulnerabilities).toBeNull();
    expect(b.stages.every((s: any) => s.quality.measured === false)).toBe(true);
    expect(b.progress).toEqual([]);
  });

  it("counts each lead once by its latest outcomes: refuted, surviving, reproduced, confirmed, false positive, withdrawn, unresolved, unchallenged", async () => {
    const ctx = await fx.sealedSnapshot(); const span = await fx.span(ctx, 5);
    const lead = () => fx.hypothesis(ctx, [span]);
    const [refuted, survived, reproduced, confirmed, falsePositive, withdrawn, unresolved, unchallenged, flipped] = [await lead(), await lead(), await lead(), await lead(), await lead(), await lead(), await lead(), await lead(), await lead()];
    await fx.evaluate(ctx, refuted!, "weakens", [span]);
    await fx.evaluate(ctx, survived!, "supports", [span]);
    await fx.evaluate(ctx, reproduced!, "supports", [span]); await fx.evaluate(ctx, reproduced!, "supports", [span], "foundry-forge");
    await fx.evaluate(ctx, confirmed!, "supports", [span]); await fx.review(confirmed!, "owner", "supports", "disclosed_adjudication");
    await fx.evaluate(ctx, falsePositive!, "supports", [span]); await fx.review(falsePositive!, "owner", "rejects", "disclosed_adjudication");
    await fx.store.withdraw("owner", withdrawn!, "duplicate of another lead");
    await fx.evaluate(ctx, unresolved!, "inconclusive", [span]);
    // the LATEST evaluation of one evaluator decides: first supports, then contradicts
    await fx.evaluate(ctx, flipped!, "supports", [span]); await fx.evaluate(ctx, flipped!, "contradicts", [span]);
    void unchallenged;

    const b = await get();
    expect(b.standings).toEqual({ confirmed: 1, false_positive: 1, withdrawn: 1, refuted: 2, reproduced: 1, survived_challenge: 1, unresolved: 1, unchallenged: 1 });
    expect(b.summary.suspects).toEqual({ open_leads: 3, unchallenged: 1, unresolved: 1, survived_challenge: 1 });
    expect(b.summary.verified).toEqual({ total: 2, reproduced: 1, confirmed_by_a_person: 1 });
    expect(b.summary.wrong).toMatchObject({ total: 4, refuted_by_a_check: 2, false_positives: 1, withdrawn: 1, missed_vulnerabilities: null });

    const l = stage(b, "lead"); const c = stage(b, "challenge"); const r = stage(b, "reproduction"); const a = stage(b, "adjudication"); const e = stage(b, "experience");
    expect([l.status, l.records, l.fired_24h]).toEqual(["active", 9, 9]);
    expect(l.counts).toMatchObject({ leads: 9, with_evidence: 9, runs: 1, sources: 1 });
    // operational is not the same as measured: three leads have a human outcome, so lead quality has a sample of exactly those
    expect(l.quality).toMatchObject({ measured: true, sample: 3 }); expect(l.quality.text).toContain("1 of 3");
    // eight challenge evaluations on seven leads; with no blinded independent review the stage is limited, and unmeasured
    expect(c.counts).toMatchObject({ evaluations: 8, leads_challenged: 7, refuted: 2, passed: 4, unresolved: 1, not_challenged: 2, blinded_independent_reviews: 0 });
    expect([c.status, c.quality.measured]).toEqual(["limited", false]);
    expect(r.counts).toMatchObject({ leads_tested: 1, reproduced: 1, refuted_by_test: 0, failed_or_inconclusive: 0, attempts: 0 }); expect(r.status).toBe("active");
    expect(a.counts).toMatchObject({ human_reviews: 2, confirmed: 1, false_positives: 1, withdrawn: 1, awaiting_a_person: 2 }); expect(a.records).toBe(3);
    expect([e.status, e.records, e.counts.adjudicated_outcomes_to_learn_from]).toEqual(["not_learning", 0, 3]);
    // the animation is driven by these: what really moved in the last 24 hours; no feedback path exists, so that edge never fires
    expect(b.flow.map((f: any) => [f.from, f.to, f.fired_24h])).toEqual([["lead", "challenge", 8], ["challenge", "reproduction", 1], ["reproduction", "adjudication", 3], ["adjudication", "experience", 0], ["experience", "lead", 0]]);
    // drill-down: the stored records themselves, with the run to open
    expect(l.items).toHaveLength(9); expect(l.items.every((i: any) => i.run_id === ctx.runId && i.evidence === 1 && i.repository === "acme/vault")).toBe(true);
    expect(c.items.map((i: any) => i.outcome).sort()).toEqual(["contradicts", "inconclusive", "supports", "supports", "supports", "supports", "supports", "weakens"]);
    expect(a.items.map((i: any) => i.outcome).sort()).toEqual(["rejects", "supports", "withdrawn"]);
    expect(b.sources).toEqual([{ source: "rule-reentrancy", kind: "deterministic_rule", leads: 9, refuted: 2, false_positive: 1, open: 3, reproduced: 1, confirmed: 1 }]);
    expect(b.progress).toHaveLength(1);
    expect(b.progress[0]).toMatchObject({ leads: 9, challenged: 7, wrong: 4, survived_challenge: 1, reproduced: 1, confirmed: 1, lessons: 0 });
  });

  it("a blinded independent review lifts the challenge stage from limited; a stored lesson and the analysis totals are counted as stored", async () => {
    const ctx = await fx.sealedSnapshot(); const span = await fx.span(ctx, 5); const id = await fx.hypothesis(ctx, [span]);
    await fx.evaluate(ctx, id, "supports", [span]); await fx.review(id, "second-reader", "needs_more_evidence");
    await db.ownerPool.query("INSERT INTO knowledge_items (item_type, title, body) VALUES ('lesson', 'A guard on the caller makes the pattern unreachable', 'recorded by the test')");
    await db.ownerPool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, output) VALUES ($1, 'analyze_structure', 90, 'analyst', 'succeeded', $2)`,
      [ctx.runId, JSON.stringify({ contracts: 349, functions: 1901, non_production_leads_excluded: { total: 12, byReason: { test_directory: 9 } } })]);
    const b = await get();
    expect(stage(b, "challenge").status).toBe("active"); expect(stage(b, "challenge").counts.blinded_independent_reviews).toBe(1);
    expect(stage(b, "adjudication").counts.unresolved).toBe(1); expect(b.standings.unresolved).toBe(2);
    expect([stage(b, "experience").status, stage(b, "experience").counts.lessons, stage(b, "experience").counts.available_for_calibration]).toEqual(["active", 1, 0]);
    expect(b.summary.knows).toEqual({ targets_analysed: 1, contracts: 349, functions: 1901 });
    expect(b.summary.wrong.non_production_leads_excluded).toBe(12); expect(stage(b, "lead").counts.non_production_excluded).toBe(12);
    expect(b.summary.learned).toEqual({ lessons: 1, fed_back: 0 });
    expect(b.flow[3]).toMatchObject({ from: "adjudication", to: "experience", fired_24h: 1 }); expect(b.flow[4]).toMatchObject({ fired_24h: 0, ever: 0 });
    expect(b.ledger.predictions_recorded).toBe(0);
  });
});
