import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { createRepositoryResearchRun, createRepositoryResearchRunIn } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { ApprovalError } from "../approvals/gate.js";
import { readResearchMode, ResearchModeError } from "../approvals/research-mode.js";
import { startApprovedRun } from "../approvals/store.js";
import { executeRun, runAutopilot } from "../autopilot/autopilot.js";
import { WorkflowWorker } from "../worker.js";
import { DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS } from "../worker-runtime.js";
import { assertIntegrationConfigured, createRuntimeRole, migratedTestDatabase, REPO_ROOT, restrictedMode, seedRun, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };
const REFUSED = /research mode refused \(research_collection_only\)/;
const setMode = (db: TestDatabase, mode: "collection_only" | "research_enabled") =>
  db.ownerPool.query("UPDATE research_mode SET mode = $1, changed_by = 'test owner', changed_at = now(), note = 'collection-only suite'", [mode]);

/**
 * Collection-only mode (migration 0050) holds at every execution boundary, whoever calls: the hub API, the runtime role writing SQL by hand,
 * any worker configuration, a queued run created before the switch, a retry, a lease re-claim, the autopilot and its executeRun, and run
 * creation. Collection work still runs, approvals are still required when research is enabled, and a database without 0050 fails closed.
 */
describe.skipIf(skipIntegration)("collection-only mode: API, policy and role boundaries (0034-0036 installed)", () => {
  let db: TestDatabase; let rt: pg.Pool; let dropRole: (() => Promise<void>) | null = null; let app: ReturnType<typeof buildApp>; let fx: GitFixture; let github: FakeSource;

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ approvalsGate: true, collectionOnly: true });
    if (restrictedMode) rt = db.pool;
    else { const r = await createRuntimeRole(db); rt = r.pool; dropRole = () => r.pool.end(); db.afterDrop = async () => { await db.adminPool.query(`DROP ROLE IF EXISTS ${r.role}`); }; }
    fx = buildGitFixture([{ path: "contracts/V.sol", content: "// SPDX-License-Identifier: MIT\npragma solidity 0.8.20;\ncontract V { function f() external {} }\n" }], { owner: "acme", repo: "vault" });
    github = new FakeSource(fx, { repositoryId: 4242 });
    const resolved = { projectName: { value: "Acme Vault" }, maxReward: { value: 250000 }, officialUrl: { value: "https://audits.sherlock.xyz/bug-bounties/777" }, chains: { value: ["Ethereum"] } };
    const programmeId = (await db.ownerPool.query<{ id: string }>(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification)
      VALUES ('sherlock:777', 'Acme Vault', 'acme vault', $1::jsonb, 'active', 'official_confirmed') RETURNING id`, [JSON.stringify(resolved)])).rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id)
      VALUES ($1, 'acme/vault', 'https://audits.sherlock.xyz/bug-bounties/777', 'scope table', 'official_page', 'official_documentation', 'high', 'main', 4242)`, [programmeId]);
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null } });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); fx?.cleanup(); await dropRole?.(); await db?.drop(); });

  it("the default after the migrations is collection_only, and the database says research is not allowed", async () => {
    expect((await db.ownerPool.query("SELECT mode, changed_by FROM research_mode")).rows).toEqual([{ mode: "collection_only", changed_by: "migration 0050" }]);
    expect((await db.ownerPool.query("SELECT research_execution_allowed() AS a")).rows[0].a).toBe(false);
    expect(await readResearchMode(db.pool)).toMatchObject({ mode: "collection_only", installed: true });
  });

  it("the runtime role (the API and every worker) can read the mode but cannot change, delete or rewrite it", async () => {
    expect((await rt.query("SELECT mode FROM research_mode")).rows[0].mode).toBe("collection_only");
    await expect(rt.query("UPDATE research_mode SET mode = 'research_enabled', changed_by = 'x', note = 'x'")).rejects.toThrow(/permission denied/);
    await expect(rt.query("INSERT INTO research_mode_changes (mode, changed_by, changed_at, note) VALUES ('research_enabled', 'x', now(), 'x')")).rejects.toThrow(/permission denied/);
    await expect(rt.query("DELETE FROM research_mode")).rejects.toThrow(/permission denied/);
    // even the owner cannot delete the row or rewrite its history
    await expect(db.ownerPool.query("DELETE FROM research_mode")).rejects.toThrow(/research mode refused \(immutable\)/);
    await expect(db.ownerPool.query("UPDATE research_mode_changes SET mode = 'research_enabled'")).rejects.toThrow(/research mode refused \(immutable\)/);
  });

  it("a Fly `writer`-like worker (may write every table) cannot enable research, forge history, enable the autopilot or queue research", async () => {
    const role = `wrm_${db.name.slice("agentsmith_test_".length)}`; const pw = randomBytes(18).toString("hex");
    await db.adminPool.query(`CREATE ROLE ${role} LOGIN PASSWORD '${pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS IN ROLE pg_read_all_data, pg_write_all_data`);
    await db.adminPool.query(`GRANT CONNECT ON DATABASE ${db.name} TO ${role}`); await db.ownerPool.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    const u = new URL(db.url); u.username = role; u.password = pw;
    const { default: pgm } = await import("pg"); const wr = new pgm.Pool({ connectionString: u.toString(), max: 2 }); wr.on("error", () => undefined);
    try {
      await expect(wr.query("UPDATE research_mode SET mode = 'research_enabled', changed_by = 'writer', note = 'self-enable'")).rejects.toThrow(/research mode refused \(not_the_owner\)/);
      await expect(wr.query("INSERT INTO research_mode_changes (mode, changed_by, changed_at, note) VALUES ('research_enabled', 'writer', now(), 'forged')")).rejects.toThrow(/research mode refused \(not_the_owner\)/);
      await expect(wr.query("UPDATE autopilot_control SET enabled = true")).rejects.toThrow(REFUSED);
      // refused before 0050's own guard by 0034's approver trigger (triggers fire in name order; the writer may not run research_is_approver)
      await expect(wr.query("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('repository_research', 'queued', '{}'::jsonb)")).rejects.toThrow(/research mode refused \(research_collection_only\)|permission denied for function research_is_approver|not_an_approver/);
      expect((await db.ownerPool.query("SELECT count(*)::int AS n FROM workflow_runs WHERE workflow_type = 'repository_research'")).rows[0].n).toBe(0);
      expect((await db.ownerPool.query("SELECT mode FROM research_mode")).rows[0].mode).toBe("collection_only");
      expect((await db.ownerPool.query("SELECT count(*)::int AS n FROM research_mode_changes WHERE changed_by = 'writer'")).rows[0].n).toBe(0);
    } finally { await wr.end().catch(() => undefined); await db.adminPool.query(`DROP OWNED BY ${role}`).catch(() => undefined); await db.adminPool.query(`DROP ROLE IF EXISTS ${role}`).catch(() => undefined); }
  });

  it("an authenticated POST /v1/autopilot/control cannot turn the autopilot on (409), and the hub shows why", async () => {
    const on = await app.inject({ method: "POST", url: "/v1/autopilot/control", headers: AUTH, payload: { enabled: true, note: "bypass attempt" } });
    expect(on.statusCode).toBe(409); expect(on.json()).toMatchObject({ error: "research_collection_only", research_mode: "collection_only" });
    expect((await db.ownerPool.query("SELECT enabled FROM autopilot_control")).rows[0].enabled).toBe(false);
    // the cap may still be changed, and switching it off is always allowed
    expect((await app.inject({ method: "POST", url: "/v1/autopilot/control", headers: AUTH, payload: { daily_cap: 2 } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/v1/autopilot/control", headers: AUTH, payload: { enabled: false } })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/v1/autopilot", headers: AUTH })).json()).toMatchObject({ research_mode: { mode: "collection_only" }, control: { enabled: false } });
  });

  it("SQL straight to the database cannot turn the autopilot on either, as the runtime role or as the owner", async () => {
    await expect(rt.query("UPDATE autopilot_control SET enabled = true, changed_by = 'x'")).rejects.toThrow(REFUSED);
    await expect(db.ownerPool.query("UPDATE autopilot_control SET enabled = true, changed_by = 'x'")).rejects.toThrow(REFUSED);
  });

  it("the autopilot does nothing at all: no verdict, no approval, no run, even with its switch forced on underneath", async () => {
    expect((await runAutopilot({ pool: db.ownerPool, github, workerId: "ap" })).status).toBe("collection_only");
    // the switch on with research enabled, then collection-only restored: the switch stays on but the pass must still do nothing
    await setMode(db, "research_enabled"); await db.ownerPool.query("UPDATE autopilot_control SET enabled = true, changed_by = 'test'"); await setMode(db, "collection_only");
    expect((await runAutopilot({ pool: db.ownerPool, github, workerId: "ap" })).status).toBe("collection_only");
    for (const t of ["research_policy_verdicts", "research_target_decisions", "workflow_runs"]) expect((await db.ownerPool.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n, t).toBe(0);
    await setMode(db, "research_enabled"); await db.ownerPool.query("UPDATE autopilot_control SET enabled = false, changed_by = 'test'"); await setMode(db, "collection_only");
  });

  it("starting an approved run is refused before anything is read (API 409 and store), and no run is created", async () => {
    const id = randomUUID();
    await expect(startApprovedRun(db.pool, id, "operator")).rejects.toBeInstanceOf(ResearchModeError);
    const r = await app.inject({ method: "POST", url: `/v1/research/approvals/${id}/start`, headers: AUTH, payload: {} });
    expect(r.statusCode).toBe(409); expect(r.json().error).toBe("research_collection_only");
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n).toBe(0);
  });

  it("with research enabled the 0034 approval gate still applies: no approval, no run", async () => {
    await setMode(db, "research_enabled");
    try {
      await expect(createRepositoryResearchRun(db.pool, { repository: "acme/vault", ref: fx.commitSha }, "operator", { structuralAnalysis: true })).rejects.toBeInstanceOf(ApprovalError);
      expect((await db.ownerPool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n).toBe(0);
    } finally { await setMode(db, "collection_only"); }
  });

  it("every change of mode is in the append-only history", async () => {
    const h = (await db.ownerPool.query("SELECT mode, changed_by FROM research_mode_changes ORDER BY id")).rows;
    expect(h[0]).toEqual({ mode: "collection_only", changed_by: "migration 0050" });
    expect(h.filter((x) => x.mode === "research_enabled").length).toBeGreaterThanOrEqual(3);
    expect(h.at(-1)).toEqual({ mode: "collection_only", changed_by: "test owner" });
  });
});

describe.skipIf(skipIntegration)("collection-only mode: the queue, workers, retries and run creation", () => {
  let db: TestDatabase; let runId = ""; let stepId = ""; let runningStep = "";
  const worker = (id = "w") => new WorkflowWorker(db.pool, id, 30, 3);
  const researchRun = async (steps: string[]) => {
    const run = (await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research', 'queued', '{}'::jsonb, 'test') RETURNING id")).rows[0]!.id;
    const ids: string[] = [];
    for (const [i, k] of steps.entries()) ids.push((await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, $2, $3, 'test', '{}'::jsonb) RETURNING id", [run, k, i])).rows[0]!.id);
    return { run, ids };
  };

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ collectionOnly: true });
    // runs queued while research was enabled, before the owner switched back to collection-only
    await setMode(db, "research_enabled");
    const a = await researchRun(["acquire_repository", "analyze_structure"]); runId = a.run; stepId = a.ids[0]!;
    const b = await researchRun(["acquire_repository"]); runningStep = b.ids[0]!;
    expect((await worker("early").claimNext(undefined, b.run))?.id).toBe(runningStep); // claimed while enabled; its lease will lapse
    await db.ownerPool.query("UPDATE workflow_steps SET lease_expires_at = now() - interval '1 minute' WHERE id = $1", [runningStep]);
    await setMode(db, "collection_only");
  });
  afterAll(async () => { await db?.drop(); });

  it("a queued research run is not claimed by any worker configuration: default, run-scoped, key-scoped, production allow-list", async () => {
    expect(await worker().claimNext()).toBeNull();
    expect(await worker().claimNext(undefined, runId)).toBeNull();
    expect(await worker().claimNext(["acquire_repository", "analyze_structure", "investigate_target", "foundry_reproduce"])).toBeNull();
    expect(await new WorkflowWorker(db.pool, "direct", 90, 3, "auto", [], DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS).claimNext()).toBeNull();
    expect((await db.ownerPool.query("SELECT status, attempt FROM workflow_steps WHERE id = $1", [stepId])).rows[0]).toEqual({ status: "queued", attempt: 0 });
  });

  it("claiming by hand-written SQL is refused by the database, as the runtime role and as the owner", async () => {
    for (const p of [db.pool, db.ownerPool]) await expect(p.query("UPDATE workflow_steps SET status = 'running', attempt = attempt + 1, lease_owner = 'rogue', lease_expires_at = now() + interval '5 minutes' WHERE id = $1", [stepId])).rejects.toThrow(REFUSED);
  });

  it("a retry (a failed step queued again) is not claimed", async () => {
    await db.ownerPool.query("UPDATE workflow_steps SET status = 'failed' WHERE id = $1", [stepId]);
    await db.ownerPool.query("UPDATE workflow_steps SET status = 'queued' WHERE id = $1", [stepId]);
    expect(await worker().claimNext(undefined, runId)).toBeNull();
  });

  it("a step left running with a lapsed lease is not re-claimed, by a worker or by SQL", async () => {
    expect(await worker("other").claimNext()).toBeNull();
    await expect(db.pool.query("UPDATE workflow_steps SET lease_owner = 'thief', attempt = attempt + 1, lease_expires_at = now() + interval '5 minutes' WHERE id = $1", [runningStep])).rejects.toThrow(REFUSED);
  });

  it("the autopilot's executeRun refuses to execute a run", async () => {
    await expect(executeRun(db.pool, new FakeSource(buildGitFixture([{ path: "a.sol", content: "contract A {}\n" }], { owner: "a", repo: "b" })), runId, "ap")).rejects.toBeInstanceOf(ResearchModeError);
  });

  it("no repository_research run can be created: through the code, or by inserting the row directly", async () => {
    await expect(createRepositoryResearchRun(db.pool, { repository: "acme/vault" }, "operator", { structuralAnalysis: true })).rejects.toBeInstanceOf(ResearchModeError);
    const c = await db.pool.connect();
    try { await expect(createRepositoryResearchRunIn(c, { repository: "acme/vault" })).rejects.toBeInstanceOf(ResearchModeError); } finally { c.release(); }
    await expect(db.pool.query("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('repository_research', 'queued', '{}'::jsonb)")).rejects.toThrow(REFUSED);
    const intake = await seedRun(db.pool, ["resolve_source"]);
    await expect(db.pool.query("UPDATE workflow_runs SET workflow_type = 'repository_research' WHERE id = $1", [intake.runId])).rejects.toThrow(REFUSED); // relabelling is creation
  });

  it("collection work still runs: an intake step is claimed as before", async () => {
    const { runId: r, stepIds } = await seedRun(db.pool, ["resolve_source"]);
    expect((await worker("collector").claimNext(undefined, r))?.id).toBe(stepIds[0]);
  });

  it("control: with research enabled by the owner, the same queued research step is claimable again", async () => {
    await setMode(db, "research_enabled");
    try { expect((await worker("enabled").claimNext(["acquire_repository"], runId))?.id).toBe(stepId); }
    finally { await setMode(db, "collection_only"); }
  });

  it("fails closed without migration 0050: no table means collection-only in the code, and research steps are not claimed", async () => {
    await db.ownerPool.query(readFileSync(join(REPO_ROOT, "db", "rollbacks", "0050_research_mode.rollback.sql"), "utf8"));
    expect(await readResearchMode(db.pool)).toMatchObject({ mode: "collection_only", installed: false });
    const run = (await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('repository_research', 'queued', '{}'::jsonb) RETURNING id")).rows[0]!.id; // no trigger now
    await db.ownerPool.query("INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, 'acquire_repository', 0, 'test', '{}'::jsonb)", [run]);
    expect(await worker().claimNext(undefined, run)).toBeNull();
    await expect(createRepositoryResearchRun(db.pool, { repository: "acme/vault" })).rejects.toBeInstanceOf(ResearchModeError);
    const { runId: r } = await seedRun(db.pool, ["resolve_source"]); expect(await worker().claimNext(undefined, r)).not.toBeNull();
  });
});
