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

  it("requires the operator token; the overview has no write route", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/brain" })).statusCode).toBe(401);
    for (const method of ["POST", "PUT", "DELETE"] as const) expect((await app.inject({ method, url: "/v1/brain", headers: AUTH })).statusCode).toBe(404);
  });

  it("an empty database: every stage is dark, nothing fired, nothing is claimed as known, verified or learned", async () => {
    const b = await get();
    expect(b.stages.map((s: any) => [s.key, s.status, s.records, s.fired_24h])).toEqual([
      ["lead", "no_records", 0, 0], ["challenge", "no_records", 0, 0], ["reproduction", "not_operational", 0, 0], ["adjudication", "awaiting_outcomes", 0, 0], ["experience", "not_learning", 0, 0]]);
    expect(b.flow.every((f: any) => f.fired_24h === 0 && f.ever === 0)).toBe(true);
    expect(b.summary.verified.total).toBe(0); expect(b.summary.learned).toMatchObject({ stored: 0, improvements_measured: 0 });
    expect(b.history).toEqual([]);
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

    // one lead followed through the loop by its id: its evidence, its challenge, its reproduction, its human verdict, in one investigation
    const trace = async (id: string) => { const r = await app.inject({ method: "GET", url: `/v1/brain/leads/${id}`, headers: AUTH }); expect(r.statusCode).toBe(200); return r.json(); };
    const t = await trace(reproduced!);
    expect(t).toMatchObject({ investigation_id: ctx.runId, lead_id: reproduced, standing: "reproduced" });
    expect(t.lead).toMatchObject({ by: "rule-reentrancy", class: "solidity-low-level-call", repository: "acme/vault" }); expect(t.lead.evidence).toEqual([{ path: "contracts/Vault.sol", from: 5, to: 5, role: "primary" }]);
    expect(t.challenge.map((x: any) => [x.by, x.outcome])).toEqual([["eval-a", "supports"]]);
    expect(t.reproduction.evaluations.map((x: any) => [x.by, x.outcome])).toEqual([["foundry-forge", "supports"]]);
    expect(t.adjudication).toEqual([]); expect(t.experience).toMatchObject({ records: [], linked: false });
    const c2 = await trace(confirmed!); expect(c2.standing).toBe("confirmed"); expect(c2.adjudication.map((x: any) => [x.by, x.kind, x.outcome])).toEqual([["owner", "disclosed_adjudication", "supports"]]);
    const w = await trace(withdrawn!); expect(w.adjudication.map((x: any) => x.outcome)).toEqual(["withdrawn"]);
    // the order of a flipped evaluation is kept: both records, oldest first
    expect((await trace(flipped!)).challenge.map((x: any) => x.outcome)).toEqual(["supports", "contradicts"]);
    expect((await app.inject({ method: "GET", url: "/v1/brain/leads/00000000-0000-4000-8000-000000000000", headers: AUTH })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/v1/brain/leads/not-an-id", headers: AUTH })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: `/v1/brain/leads/${reproduced}` })).statusCode).toBe(401);

    // history: one week, with the running total of verified findings (1 reproduced + 1 confirmed)
    expect(b.history).toHaveLength(1);
    expect(b.history[0]).toMatchObject({ leads: 9, wrong: 4, verified: 2, reproduced: 1, confirmed: 1, adjudicated: 2, cumulative_verified: 2, cumulative_confirmed: 1, cumulative_lessons: 0 });
  });

  it("the owner records a verdict from the hub: stored as a human adjudication, append-only, a later verdict supersedes and both stay; nothing else can be written", async () => {
    const ctx = await fx.sealedSnapshot(); const span = await fx.span(ctx, 5); const id = await fx.hypothesis(ctx, [span]); await fx.evaluate(ctx, id, "supports", [span]);
    const post = (path: string, body: unknown, headers: Record<string, string> = AUTH) => app.inject({ method: "POST", url: `/v1/brain/leads/${id}/${path}`, headers, payload: body as object });
    expect((await post("adjudication", { verdict: "confirmed", reasoning: "reproduced by hand on a fork" }, {})).statusCode).toBe(401);
    expect((await post("adjudication", { verdict: "confirmed", reasoning: "short" })).statusCode).toBe(400);
    expect((await post("adjudication", { verdict: "supports", reasoning: "not one of the four verdicts" })).statusCode).toBe(400);
    expect((await post("adjudication", { verdict: "confirmed", reasoning: "reproduced by hand on a fork", severity: "high" })).statusCode).toBe(400);
    // verdicts the applied schema cannot hold are refused by name, never stored as something else
    const refused = await post("adjudication", { verdict: "out_of_scope", reasoning: "the contract is not in the programme scope" });
    expect([refused.statusCode, refused.json().error]).toEqual([409, "verdict_not_storable_yet"]);
    expect((await db.ownerPool.query("SELECT count(*)::int AS n FROM hypothesis_reviews WHERE hypothesis_id = $1", [id])).rows[0].n).toBe(0);
    expect((await app.inject({ method: "POST", url: "/v1/brain/leads/00000000-0000-4000-8000-000000000000/adjudication", headers: AUTH, payload: { verdict: "confirmed", reasoning: "no such lead exists here" } })).statusCode).toBe(404);

    const before = stage(await get(), "adjudication").counts;
    const first = await post("adjudication", { verdict: "confirmed", reasoning: "reproduced by hand on a fork" });
    expect(first.statusCode).toBe(201); expect(first.json()).toMatchObject({ verdict: "confirmed", adjudicator: "owner" });
    expect(first.json().trace).toMatchObject({ standing: "confirmed", investigation_id: ctx.runId }); expect(first.json().trace.adjudication.map((x: any) => [x.by, x.kind, x.outcome, x.text])).toEqual([["owner", "disclosed_adjudication", "supports", "reproduced by hand on a fork"]]);
    expect(stage(await get(), "adjudication").counts).toMatchObject({ human_reviews: before.human_reviews + 1, confirmed: before.confirmed + 1 });
    // the owner changes their mind: the later verdict decides the standing; the earlier one is still on record, in order
    const second = await post("adjudication", { verdict: "false_positive", reasoning: "the guard in the caller makes it unreachable" });
    expect(second.json().trace.standing).toBe("false_positive"); expect(second.json().trace.adjudication.map((x: any) => x.outcome)).toEqual(["supports", "rejects"]);
    const rows = (await db.ownerPool.query("SELECT reviewer_kind, reviewer_id, review_mode, verdict FROM hypothesis_reviews WHERE hypothesis_id = $1 ORDER BY created_at", [id])).rows;
    expect(rows).toEqual([{ reviewer_kind: "human", reviewer_id: "owner", review_mode: "disclosed_adjudication", verdict: "supports" }, { reviewer_kind: "human", reviewer_id: "owner", review_mode: "disclosed_adjudication", verdict: "rejects" }]);
    for (const [v, standing] of [["insufficient_evidence", "unresolved"], ["unresolved", "unresolved"]] as const) expect((await post("adjudication", { verdict: v, reasoning: "cannot be settled from the code alone" })).json().trace.standing).toBe(standing);
    // withdrawal: its own record, with the reason
    expect((await post("withdrawal", { reason: "" })).statusCode).toBe(400);
    const w = await post("withdrawal", { reason: "duplicate of an earlier lead" });
    expect(w.statusCode).toBe(201); expect(w.json().trace.standing).toBe("withdrawn"); expect(w.json().trace.adjudication.at(-1)).toMatchObject({ kind: "withdrawal", by: "owner", text: "duplicate of an earlier lead" });
    expect(w.json().trace.adjudication_vocabulary).toMatchObject({ available: ["confirmed", "false_positive", "insufficient_evidence", "unresolved"], not_yet: ["out_of_scope", "valid_wrong_severity", "duplicate"] });
    // no other write exists
    for (const method of ["PUT", "DELETE", "PATCH"] as const) expect((await app.inject({ method, url: `/v1/brain/leads/${id}/adjudication`, headers: AUTH })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: `/v1/brain/leads/${id}`, headers: AUTH, payload: {} })).statusCode).toBe(404);
  });

  it("a blinded independent review lifts the challenge stage from limited; a stored lesson and the analysis totals are counted as stored", async () => {
    const was = await get();
    const ctx = await fx.sealedSnapshot(); const span = await fx.span(ctx, 5); const id = await fx.hypothesis(ctx, [span]);
    await fx.evaluate(ctx, id, "supports", [span]); await fx.review(id, "second-reader", "needs_more_evidence");
    await db.ownerPool.query("INSERT INTO knowledge_items (item_type, title, body) VALUES ('lesson', 'A guard on the caller makes the pattern unreachable', 'recorded by the test')");
    await db.ownerPool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, output) VALUES ($1, 'analyze_structure', 90, 'analyst', 'succeeded', $2)`,
      [ctx.runId, JSON.stringify({ contracts: 349, functions: 1901, non_production_leads_excluded: { total: 12, byReason: { test_directory: 9 } } })]);
    const b = await get();
    expect(stage(b, "challenge").status).toBe("active"); expect(stage(b, "challenge").counts.blinded_independent_reviews).toBe(1);
    expect(stage(b, "adjudication").counts.unresolved).toBe(stage(was, "adjudication").counts.unresolved + 1); expect(b.standings.unresolved).toBe(was.standings.unresolved + 1);
    // stored is not learned: one record is kept, and nothing has improved because of it
    expect(stage(b, "experience").counts).toMatchObject({ records_stored: 1, linked_to_an_investigation: 0, used_for_calibration: 0, improvements_measured: 0 }); expect(stage(b, "experience").status).toBe("active");
    expect(b.summary.knows).toEqual({ targets_analysed: 1, contracts: 349, functions: 1901 });
    expect(b.summary.wrong.non_production_leads_excluded).toBe(12); expect(stage(b, "lead").counts.non_production_excluded).toBe(12);
    expect(b.summary.learned).toMatchObject({ stored: 1, improvements_measured: 0 });
    expect(b.flow[3]).toMatchObject({ from: "adjudication", to: "experience", fired_24h: 1 }); expect(b.flow[4]).toMatchObject({ fired_24h: 0, ever: 0 });
    expect(b.ledger.predictions_recorded).toBe(0);
  });
});
