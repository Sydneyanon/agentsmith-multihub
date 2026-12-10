import { randomBytes } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { registerMissionRoutes } from "../mission/routes.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

describe.skipIf(skipIntegration)("GET /v1/mission over real Postgres (Mission Control, read-only)", () => {
  let db: TestDatabase;
  let app: FastifyInstance;
  const get = async () => { const r = await app.inject({ method: "GET", url: "/v1/mission", headers: AUTH }); expect(r.statusCode).toBe(200); return r.json(); };

  beforeAll(async () => {
    assertIntegrationConfigured();
    db = await migratedTestDatabase();
    // Migration 0059 records the owner's Cantina decision as a 'manual' source_enabled row in bounty_collection_runs (as the enable route
    // does). These tests start from a database where no collection has ever run, so that record is removed first.
    await (db.ownerPool ?? db.pool).query("DELETE FROM bounty_collection_runs WHERE summary->>'action' IN ('source_enabled', 'source_disabled')");
    app = Fastify({ logger: false });
    registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }));
    registerMissionRoutes(app, db.pool);
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("requires the operator token and has no write route", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/mission" })).statusCode).toBe(401);
    for (const method of ["POST", "PUT", "DELETE"] as const) expect((await app.inject({ method, url: "/v1/mission", headers: AUTH })).statusCode).toBe(404);
  });

  it("an empty database: no sweep, no bounties, nothing being worked on; the replay is present and labelled", async () => {
    const m = await get();
    expect(m.scout.sweeping).toBe(false); expect(m.scout.last_run).toBeNull();
    expect(m.bounties.top).toEqual([]); expect(m.current).toEqual({ active: [], last_finished: null });
    expect(m.replay.label).toMatch(/^REPLAY/);
    expect(m.scout.sources.length).toBeGreaterThan(0); // seeded source registry (0011)
  });

  it("sweeps only while a collection run is recorded as running, and shows an active research run with its steps and bounty", async () => {
    await db.ownerPool.query("INSERT INTO bounty_collection_runs (trigger, started_by, status) VALUES ('schedule', 'scheduler', 'running')");
    const prog = await db.ownerPool.query<{ id: string }>("INSERT INTO bounty_programs (canonical_key, project_name, name_key) VALUES ('test:1', 'Fixture Protocol', 'fixture protocol') RETURNING id");
    const run = await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input, created_by, started_at) VALUES ('repository_research', 'running', '{}'::jsonb, 'operator', now()) RETURNING id");
    const runId = run.rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, attempt, started_at, completed_at, lease_owner, lease_expires_at)
      VALUES ($1, 'acquire_repository', 1, 'test', 'succeeded', 1, now(), now(), NULL, NULL), ($1, 'analyze_structure', 2, 'test', 'running', 1, now(), NULL, 'w1', now() + interval '1 minute'), ($1, 'challenge_leads', 3, 'test', 'queued', 0, NULL, NULL, NULL, NULL)`, [runId]);
    await db.ownerPool.query("INSERT INTO bounty_research_links (bounty_program_id, repository, workflow_run_id, reason, created_by) VALUES ($1, 'acme/fixture', $2, 'test', 'test')", [prog.rows[0]!.id, runId]);
    const m = await get();
    expect(m.scout.sweeping).toBe(true);
    expect(m.current.active).toHaveLength(1);
    expect(m.current.active[0]).toMatchObject({ id: runId, status: "running", project_name: "Fixture Protocol", repository: "acme/fixture" });
    expect(m.current.active[0].steps.map((s: { key: string; status: string; live: boolean | null }) => [s.key, s.status, s.live])).toEqual([["acquire_repository", "succeeded", null], ["analyze_structure", "running", true], ["challenge_leads", "queued", null]]);
  });
});
