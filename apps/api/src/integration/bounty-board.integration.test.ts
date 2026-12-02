import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { fakeHttp, standardRoutes } from "../bounties/testing/fixtures.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

/**
 * The Bounties page end to end: the owner pastes a URL, the system organises what it finds (records, matches, resolves, scores), the
 * programme appears on the priority board in order, re-adding the same URL does not duplicate it, and a programme with an active
 * research run is shown as being worked on (with its current step).
 */
describe.skipIf(skipIntegration)("bounty board: add a URL -> organised -> ranked -> worked on", () => {
  let db: TestDatabase;
  let app: ReturnType<typeof buildApp>;
  const page = `<html><head><title>New programmes</title></head><body><ul>
    <li><a href="https://audits.sherlock.xyz/bug-bounties/56">Usual</a> bug bounty up to $16M</li>
    <li>Fixture Finance bug bounty: up to $250,000 for smart contract vulnerabilities, see https://fixture-finance.example/security</li>
  </ul></body></html>`;
  const routes = () => ({ ...standardRoutes(), "https://news.example/robots.txt": { status: 404, body: "" }, "https://news.example/new-programmes": { body: page } });
  const board = async () => { const r = await app.inject({ method: "GET", url: "/v1/bounties/board", headers: AUTH }); expect(r.statusCode).toBe(200); return r.json() as { total: number; items: Array<Record<string, any>> }; };

  beforeAll(async () => {
    assertIntegrationConfigured();
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http: fakeHttp(routes()), publicCacheMs: 0 } });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("requires the operator token", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/bounties/board" })).statusCode).toBe(401);
  });

  it("a pasted URL is organised into ranked records; adding it again does not duplicate", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/bounties/imports", headers: AUTH, payload: { url: "https://news.example/new-programmes" } });
    expect(r.statusCode).toBe(201);
    const report = r.json();
    expect(report).toMatchObject({ status: "succeeded", retrieved: true, discovered: 2 });
    const names = report.items.map((i: { project: string }) => i.project);
    expect(names).toContain("Fixture Finance");

    const b = await board();
    expect(b.total).toBeGreaterThanOrEqual(2);
    const ff = b.items.find((i) => i.project === "Fixture Finance")!;
    expect(ff).toBeDefined();
    expect(typeof ff.priority).toBe("number"); // scored on import
    expect(ff.reward).toBe(250000);
    expect(ff.verification).not.toBe("official_confirmed"); // one web page is not an official source
    expect(ff.working).toBeNull();
    const pr = b.items.map((i) => i.priority).filter((p) => p !== null) as number[];
    expect([...pr].sort((x, y) => y - x)).toEqual(pr); // priority order

    const again = await app.inject({ method: "POST", url: "/v1/bounties/imports", headers: AUTH, payload: { url: "https://news.example/new-programmes" } });
    expect(again.json()).toMatchObject({ added: 0 });
    expect((await board()).items.filter((i) => i.project === "Fixture Finance")).toHaveLength(1);
  });

  it("a programme with an active research run is shown as being worked on, with its current step", async () => {
    const ff = (await board()).items.find((i) => i.project === "Fixture Finance")!;
    const run = await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input, created_by, started_at) VALUES ('repository_research', 'running', '{}'::jsonb, 'operator', now()) RETURNING id");
    await db.ownerPool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, attempt, completed_at, lease_owner, lease_expires_at)
      VALUES ($1, 'acquire_repository', 1, 't', 'succeeded', 1, now(), NULL, NULL), ($1, 'analyze_structure', 2, 't', 'running', 1, NULL, 'w1', now() + interval '1 minute'), ($1, 'challenge_leads', 3, 't', 'queued', 0, NULL, NULL, NULL)`, [run.rows[0]!.id]);
    await db.ownerPool.query("INSERT INTO bounty_research_links (bounty_program_id, repository, workflow_run_id, reason, created_by) VALUES ($1, 'fixture/finance', $2, 'test', 'test')", [ff.id, run.rows[0]!.id]);
    const w = (await board()).items.find((i) => i.id === ff.id)!.working;
    expect(w).toMatchObject({ run_id: run.rows[0]!.id, status: "running", repository: "fixture/finance", step: "analyze_structure", step_status: "running", live: true });
    const detail = (await app.inject({ method: "GET", url: `/v1/bounties/${ff.id}`, headers: AUTH })).json();
    expect(detail.research).toEqual([expect.objectContaining({ run_id: run.rows[0]!.id, status: "running", repository: "fixture/finance", step: "analyze_structure", live: true })]);
    expect(detail.repositories).toMatchObject({ from_programme_facts: expect.any(Array), mapped: [] });
    expect(detail.eligibility).toMatchObject({ tier: expect.any(String) });
    await db.ownerPool.query("UPDATE workflow_runs SET status = 'succeeded' WHERE id = $1", [run.rows[0]!.id]);
    expect((await board()).items.find((i) => i.id === ff.id)!.working).toBeNull(); // finished work is not "being worked on"
  });
});
