import { randomBytes } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthFailureLimiter, registerBearerAuth } from "../auth.js";
import { registerEngineEvaluationRoutes } from "../engine-evaluation/routes.js";
import { REGISTRY } from "../engine-evaluation/registry.generated.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

describe.skipIf(skipIntegration)("GET /v1/engine/evaluation over real Postgres (Engine Control Room, read-only)", () => {
  let db: TestDatabase;
  let app: FastifyInstance;
  const get = async () => { const r = await app.inject({ method: "GET", url: "/v1/engine/evaluation", headers: AUTH }); expect(r.statusCode).toBe(200); return r.json(); };

  beforeAll(async () => {
    assertIntegrationConfigured();
    db = await migratedTestDatabase();
    // Migration 0059 records the owner's Cantina decision as a 'manual' source_enabled row in bounty_collection_runs (as the enable route
    // does). These tests start from a database where no collection has ever run, so that record is removed first.
    await (db.ownerPool ?? db.pool).query("DELETE FROM bounty_collection_runs WHERE summary->>'action' IN ('source_enabled', 'source_disabled')");
    app = Fastify({ logger: false });
    registerBearerAuth(app, TOKEN, new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }));
    registerEngineEvaluationRoutes(app, db.pool, { build: { commit: null, image: null, built_at: null, source: "none" }, workerApiEnabled: false });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("requires the operator token and has no write route", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/engine/evaluation" })).statusCode).toBe(401);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) expect((await app.inject({ method, url: "/v1/engine/evaluation", headers: AUTH })).statusCode).toBe(404);
  });

  it("an empty database: every machine and activity is stated from records, with nothing invented", async () => {
    const b = await get();
    expect(b.read_only).toBe(true);
    expect(b.registry.measurements).toBe(REGISTRY.measurements.length);
    const machines = Object.fromEntries(b.machines.map((m: { id: string }) => [m.id, m]));
    expect(machines.api.state).toBe("running");
    expect(machines.collector.state).toBe("no_runs_recorded");
    expect(machines.collector.last_24h).toEqual({ runs: 0, succeeded: 0, by_watchdog: 0 });
    expect(machines.worker).toMatchObject({ state: "not_activated", connected_sessions: 0 });
    expect(machines.sentinel.state).toBe("not_built");
    for (const c of b.components) expect(c.activity_in_this_database).toEqual([]);
  });

  it("reports recorded collection runs and engine steps as they are in the database", async () => {
    await db.ownerPool.query("INSERT INTO bounty_collection_runs (trigger, started_by, status, finished_at) VALUES ('schedule', 'api-watchdog', 'succeeded', now()), ('schedule', 'scheduler', 'failed', now())");
    const run = await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research', 'succeeded', '{}'::jsonb, 'operator') RETURNING id");
    await db.ownerPool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, attempt, started_at, completed_at) VALUES ($1, 'analyze_structure', 1, 'test', 'succeeded', 1, now(), now())`, [run.rows[0]!.id]);
    const b = await get();
    const collector = b.machines.find((m: { id: string }) => m.id === "collector");
    expect(collector.last_24h).toEqual({ runs: 2, succeeded: 1, by_watchdog: 1 });
    expect(["succeeded", "failed"]).toContain(collector.state);
    const structural = b.components.find((c: { component: { id: string } }) => c.component.id === "structural");
    expect(structural.activity_in_this_database).toEqual([expect.objectContaining({ step_key: "analyze_structure", status: "succeeded", steps: 1 })]);
    expect(b.components.find((c: { component: { id: string } }) => c.component.id === "slither").activity_in_this_database).toEqual([]);
  });
});
