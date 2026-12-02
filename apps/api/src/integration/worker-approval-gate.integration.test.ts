import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRepositoryResearchRunIn } from "../acquisition/step.js";
import { ApprovalError } from "../approvals/gate.js";
import { recordApprovalIn } from "../approvals/store.js";
import { cancelUnapprovedResearchRuns, listUnapprovedResearchRuns } from "../approvals/unapproved-runs.js";
import { approvalGatePolicy, WorkflowWorker } from "../worker.js";
import { APPROVALS_MIGRATION, applyApprovalsDraft, SIGNATURES_MIGRATION } from "./drafts.js";
import { migratedTestDatabase, REPO_ROOT, runScript, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Owner requirement 2026-11-30: the WORKER can only execute explicitly approved research runs, fails closed without the approval gate
 * (0034), never executes a run queued before the gate existed, and its database role can neither create a run nor record an approval.
 * THROWAWAY databases only; the worker role below gets the WORKER grant profile (db-roles.ts WORKER_PROFILE_EXCLUDED).
 */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 120_000 });
const X = "a".repeat(40); const Y = "b".repeat(40);
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { return e instanceof ApprovalError ? e.code : (e as { code?: string }).code === "42501" ? "permission_denied" : /\((\w+)\)/.exec(String((e as Error).message))?.[1] ?? String((e as Error).message); } };

/** A login role with the WORKER grant profile, plus SELECT only on the 0034 tables (the worker reads approvals, never writes them). */
async function createWorkerRole(db: TestDatabase): Promise<{ role: string; pool: pg.Pool }> {
  const role = `wk_${db.name.slice("agentsmith_test_".length)}`; const password = randomBytes(18).toString("hex");
  await db.adminPool.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
  await db.adminPool.query(`GRANT CONNECT ON DATABASE ${db.name} TO ${role}`);
  // before 0034 is applied (production order) the manifest already lists its tables: only absent ones are skipped, never an unlisted one
  const r = await runScript("scripts/apply-runtime-grants.ts", { DIRECT_DATABASE_URL: db.url, RUNTIME_ROLE: role, RUNTIME_GRANTS_PROFILE: "worker", RUNTIME_GRANTS_ALLOW_ABSENT: "true" });
  if (r.code !== 0) throw new Error(`apply-runtime-grants (worker) failed: ${r.stderr.slice(0, 600)}`);
  const u = new URL(db.url); u.username = role; u.password = password;
  const pool = new pg.Pool({ connectionString: u.toString(), max: 5 }); pool.on("error", () => undefined);
  return { role, pool };
}

/** The 0034 draft's tables for the worker: SELECT only (the API's runtime role gets the draft overlay's SELECT, INSERT). */
async function grantWorkerReads(db: TestDatabase, role: string): Promise<void> {
  for (const t of ["research_target_proposals", "research_target_decisions", "research_run_approvals", "research_approver_roles"]) await db.ownerPool.query(`GRANT SELECT ON ${t} TO ${role}`);
}

describe.skipIf(skipIntegration)("the worker executes only approved runs, and its role cannot approve its own work", () => {
  let db: TestDatabase; let wk: { role: string; pool: pg.Pool } | undefined;
  const owner = () => db.ownerPool;
  const inTx = async <T>(f: (c: pg.PoolClient) => Promise<T>) => { const c = await owner().connect(); try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } };
  /** A run exactly as an intake created it BEFORE 0034 existed: queued, with its acquisition step, no approval. */
  const legacyRun = async (repo: string) => (await inTx((c) => createRepositoryResearchRunIn(c, { repository: repo, ref: X }, "intake-before-0034"))).runId;
  const approvedRun = async (repo: string, ref = Y) => {
    const a = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: repo, ref, stages: {} }));
    return (await inTx((c) => createRepositoryResearchRunIn(c, { repository: repo, ref }, "owner", { approval: a }))).runId;
  };

  beforeEach(async () => { db = await migratedTestDatabase(); });
  afterEach(async () => { await wk?.pool.end().catch(() => undefined); wk = undefined; await db?.drop(); });

  it("production policy always requires the gate; only an explicit non-production setting relaxes it", () => {
    expect(approvalGatePolicy({ NODE_ENV: "production" })).toBe("require");
    expect(approvalGatePolicy({ NODE_ENV: "production", HUB_REQUIRE_APPROVAL_GATE: "false" })).toBe("require");
    expect(approvalGatePolicy({ NODE_ENV: "development", HUB_REQUIRE_APPROVAL_GATE: "true" })).toBe("require");
    expect(approvalGatePolicy({ NODE_ENV: "test" })).toBe("auto");
  });

  it("WITHOUT 0034: a requiring worker claims nothing (fails closed); the legacy test mode still works", async () => {
    await legacyRun("acme/vault");
    expect(await code(new WorkflowWorker(owner(), "w-require", 30, 3, "require").claimNext())).toBe("approvals_not_installed");
    expect((await owner().query("SELECT count(*)::int AS n FROM workflow_steps WHERE status = 'running'")).rows[0].n).toBe(0);
    expect(await new WorkflowWorker(owner(), "w-auto", 30, 3, "auto").claimNext()).not.toBeNull();
  });

  it("a half-installed gate counts as missing: tables without the binding trigger, or a trigger disabled", async () => {
    await applyApprovalsDraft(db);
    const w = new WorkflowWorker(owner(), "w", 30, 3, "require");
    expect(await w.claimNext()).toBeNull(); // installed, nothing queued
    await owner().query("ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approval");
    expect(await code(w.claimNext())).toBe("approvals_not_installed");
    await owner().query("ALTER TABLE workflow_runs ENABLE TRIGGER workflow_runs_research_approval");
    await owner().query("DROP TRIGGER workflow_runs_research_binding ON workflow_runs");
    expect(await code(w.claimNext())).toBe("approvals_not_installed");
  });

  it("WITH 0034: a run queued before the gate is never claimed (any mode, onlyRunId included); an approved run is", async () => {
    const legacy = await legacyRun("acme/legacy");
    wk = await createWorkerRole(db); // created before the draft, as production would be (the draft's tables then get SELECT only)
    await applyApprovalsDraft(db); await grantWorkerReads(db, wk.role);
    for (const mode of ["require", "auto"] as const) {
      const w = new WorkflowWorker(wk.pool, `w-${mode}`, 30, 3, mode);
      expect(await w.claimNext()).toBeNull();
      expect(await w.claimNext(undefined, legacy)).toBeNull();
    }
    const ok = await approvedRun("acme/approved");
    const step = await new WorkflowWorker(wk.pool, "w-require", 30, 3, "require").claimNext();
    expect(step?.workflow_run_id).toBe(ok);
    expect((await owner().query("SELECT status FROM workflow_runs WHERE id = $1", [legacy])).rows[0].status).toBe("queued");
    // an expired lease on an approved run is re-claimable; a legacy run with a stale "running" step is not
    await owner().query(`UPDATE workflow_steps SET status = 'running', lease_expires_at = now() - interval '1 hour' WHERE workflow_run_id = $1`, [legacy]);
    await owner().query(`UPDATE workflow_steps SET lease_expires_at = now() - interval '1 hour' WHERE workflow_run_id = $1`, [ok]);
    expect((await new WorkflowWorker(wk.pool, "w2", 30, 3, "require").claimNext())?.workflow_run_id).toBe(ok);
  });

  it("the worker ROLE cannot create a run, record a proposal, decision or approval, retarget a run, or switch the gate off", async () => {
    wk = await createWorkerRole(db);
    await applyApprovalsDraft(db); await grantWorkerReads(db, wk.role);
    const ok = await approvedRun("acme/approved");
    const decision = (await owner().query("SELECT decision_id FROM research_run_approvals WHERE workflow_run_id = $1", [ok])).rows[0].decision_id as string;
    const as = (sql: string, params: unknown[] = []) => code(wk!.pool.query(sql, params));
    expect(await as(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'worker')`, [JSON.stringify({ value: "evil/x", ref: X })])).toBe("permission_denied");
    expect(await as(`INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('link_or_idea_intake','queued','{}'::jsonb)`)).toBe("permission_denied");
    expect(await as(`INSERT INTO research_target_decisions (kind, decision, decided_by, decided_by_kind, repository, ref) VALUES ('operator_targeted','approved','worker','human','evil/x',$1)`, [X])).toBe("permission_denied");
    expect(await as(`INSERT INTO research_run_approvals (workflow_run_id, decision_id) VALUES ($1, $2)`, [ok, decision])).toBe("permission_denied");
    expect(await as(`INSERT INTO research_target_proposals (bounty_program_id, repository) VALUES (gen_random_uuid(), 'evil/x')`)).toBe("permission_denied");
    expect(await as(`UPDATE workflow_runs SET input = jsonb_set(input, '{value}', '"evil/x"') WHERE id = $1`, [ok])).toBe("approval_target_changed");
    expect(await as(`ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approval`)).not.toBe("resolved");
    expect(await as(`DROP TRIGGER workflow_runs_research_binding ON workflow_runs`)).not.toBe("resolved");
    expect(await as(`SET session_replication_role = replica`)).not.toBe("resolved");
    expect(await as(`DELETE FROM research_run_approvals`)).not.toBe("resolved");
    // what the worker legitimately does still works: read approvals, advance its claimed step
    expect((await wk.pool.query("SELECT count(*)::int AS n FROM research_run_approvals")).rows[0].n).toBe(1);
    const step = await new WorkflowWorker(wk.pool, "w", 30, 3, "require").claimNext();
    expect(step?.workflow_run_id).toBe(ok);
  });

  it("runs queued before the gate are listed read-only, and cancelled only on an explicit request, with audit events", async () => {
    const a = await legacyRun("acme/one"); const b = await legacyRun("acme/two");
    expect(await code(listUnapprovedResearchRuns(owner()))).toBe("approvals_not_installed"); // refuses without the gate
    await applyApprovalsDraft(db);
    const ok = await approvedRun("acme/approved");
    const listed = await listUnapprovedResearchRuns(owner());
    expect(listed.map((r) => r.id).sort()).toEqual([a, b].sort());
    expect(listed.map((r) => r.repository).sort()).toEqual(["acme/one", "acme/two"]);
    expect((await owner().query("SELECT count(*)::int AS n FROM workflow_runs WHERE status = 'cancelled'")).rows[0].n).toBe(0); // listing changed nothing
    expect(await code(cancelUnapprovedResearchRuns(owner(), " "))).not.toBe("resolved");
    const r = await cancelUnapprovedResearchRuns(owner(), "owner");
    expect(r.cancelled.sort()).toEqual([a, b].sort());
    expect((await owner().query("SELECT status FROM workflow_runs WHERE id = $1", [ok])).rows[0].status).toBe("queued"); // approved run untouched
    expect((await owner().query("SELECT count(*)::int AS n FROM workflow_steps WHERE workflow_run_id = ANY($1) AND status <> 'cancelled'", [[a, b]])).rows[0].n).toBe(0);
    expect((await owner().query("SELECT count(*)::int AS n FROM audit_events WHERE action = 'workflow_run.cancelled_unapproved' AND actor = 'owner'")).rows[0].n).toBe(2);
    expect(await listUnapprovedResearchRuns(owner())).toEqual([]);
  });

  it("the worker process refuses to start in production without the gate (exit 78)", () => {
    const r = spawnSync(process.execPath, ["--import", "tsx", join(REPO_ROOT, "apps/api/src/worker-main.ts")], {
      cwd: REPO_ROOT, encoding: "utf8", timeout: 60_000,
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", NODE_ENV: "production", DATABASE_URL: db.url, DATABASE_SSL_VERIFY: "false", HUB_REQUIRE_RESTRICTED_DB_ROLE: "false" },
    });
    expect(r.status).toBe(78);
    expect(r.stdout + r.stderr).toMatch(/worker_approval_gate_missing|human-approval gate/);
  });
});

/**
 * Option (a), owner decision 2026-11-30: on Fly Managed Postgres the worker can only be a `writer` user (GRANT/REVOKE refused there).
 * Emulated here as a role with pg_read_all_data + pg_write_all_data and NO table grants: it can write every table, so only the
 * database's approver guard stands between it and a forged approval. THROWAWAY databases only.
 */
describe.skipIf(skipIntegration)("a Fly `writer`-like worker cannot create runs or approvals: the database approver guard", () => {
  let db: TestDatabase; let wr: pg.Pool | undefined; let wrRole = "";
  const owner = () => db.ownerPool;
  const inTx = async <T>(f: (c: pg.PoolClient) => Promise<T>) => { const c = await owner().connect(); try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } };
  const refused = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { const m = String((e as Error).message); return /not_an_approver|not_the_owner/.test(m) ? "not_an_approver" : (e as { code?: string }).code === "42501" ? "permission_denied" : /\((\w+)\)/.exec(m)?.[1] ?? m; } };
  beforeEach(async () => {
    db = await migratedTestDatabase(); await applyApprovalsDraft(db);
    wrRole = `wr_${db.name.slice("agentsmith_test_".length)}`; const pw = randomBytes(18).toString("hex");
    await db.adminPool.query(`CREATE ROLE ${wrRole} LOGIN PASSWORD '${pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS IN ROLE pg_read_all_data, pg_write_all_data`);
    await db.adminPool.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${db.name} TO ${wrRole}`);
    await db.ownerPool.query(`GRANT USAGE ON SCHEMA public TO ${wrRole}`);
    const u = new URL(db.url); u.username = wrRole; u.password = pw;
    wr = new pg.Pool({ connectionString: u.toString(), max: 3 }); wr.on("error", () => undefined);
  });
  afterEach(async () => { await wr?.end().catch(() => undefined); await db?.drop(); });

  it("the writer is refused every approval-path write, including the approver list, TRUNCATE and temp-table shadowing", async () => {
    const as = (sql: string, params: unknown[] = []) => refused(wr!.query(sql, params));
    expect(await as(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'w')`, [JSON.stringify({ value: "evil/x", ref: X })])).toBe("not_an_approver");
    expect(await as(`INSERT INTO research_target_decisions (kind, decision, decided_by, decided_by_kind, repository, ref) VALUES ('operator_targeted','approved','w','human','evil/x',$1)`, [X])).toBe("not_an_approver");
    expect(await as(`INSERT INTO research_run_approvals (workflow_run_id, decision_id) VALUES (gen_random_uuid(), gen_random_uuid())`)).toBe("not_an_approver");
    expect(await as(`INSERT INTO research_target_proposals (bounty_program_id, repository) VALUES (gen_random_uuid(), 'evil/x')`)).toBe("not_an_approver");
    expect(await as(`INSERT INTO research_approver_roles (role_name) VALUES (current_user)`)).toBe("not_an_approver");
    await owner().query("INSERT INTO research_approver_roles (role_name) VALUES ('someone_else')");
    expect(await as(`DELETE FROM research_approver_roles`)).toBe("not_an_approver");
    expect(await as(`UPDATE research_approver_roles SET role_name = current_user`)).toBe("not_an_approver");
    for (const t of ["research_run_approvals", "research_target_decisions", "research_target_proposals", "research_approver_roles"]) expect(await as(`TRUNCATE ${t} CASCADE`)).not.toBe("resolved");
    expect(await as(`ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approver`)).not.toBe("resolved");
    expect(await as(`DROP TRIGGER research_run_approvals_approver ON research_run_approvals`)).not.toBe("resolved");
    expect(await as(`ALTER FUNCTION research_is_approver() SET search_path = pg_temp, public`)).not.toBe("resolved");
    // temp-table shadowing: a temporary approver list containing the writer must not count
    const c = await wr!.connect();
    try {
      await c.query("CREATE TEMP TABLE research_approver_roles (role_name name)");
      await c.query("INSERT INTO research_approver_roles VALUES (current_user)");
      expect(await refused(c.query(`INSERT INTO research_target_decisions (kind, decision, decided_by, decided_by_kind, repository, ref) VALUES ('operator_targeted','approved','w','human','evil/x',$1)`, [X]))).toBe("not_an_approver");
    } finally { c.release(); }
  });

  it("the writer still does the worker's job on an approved run, and cannot claim an unapproved one even with a fake temp approvals table", async () => {
    const a = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/ok", ref: Y, stages: {} }));
    const ok = (await inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/ok", ref: Y }, "owner", { approval: a }))).runId;
    // an unapproved run, as if queued before the gate: inserted with the run triggers briefly disabled by the owner
    await owner().query("ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approval");
    const legacy = (await inTx((c) => c.query<{ id: string }>(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'old') RETURNING id`, [JSON.stringify({ value: "acme/old", ref: X })]))).rows[0]!.id;
    await owner().query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, 'acquire_repository', 0, 'repository_acquirer', '{}'::jsonb)`, [legacy]);
    await owner().query("ALTER TABLE workflow_runs ENABLE TRIGGER workflow_runs_research_approval");
    const c = await wr!.connect();
    try {
      await c.query("CREATE TEMP TABLE research_run_approvals (workflow_run_id uuid, decision_id uuid)");
      await c.query("INSERT INTO research_run_approvals VALUES ($1, gen_random_uuid())", [legacy]);
    } finally { c.release(); }
    const w = new WorkflowWorker(wr!, "writer-worker", 30, 3, "require");
    const first = await w.claimNext(); expect(first?.workflow_run_id).toBe(ok);
    expect(await w.claimNext(undefined, legacy)).toBeNull();
    expect((await owner().query("SELECT count(*)::int AS n FROM audit_events WHERE action = 'workflow_step.claimed' AND actor = 'writer-worker'")).rows[0].n).toBe(1);
  });

  it("the owner and an owner-listed approver may write; the rollback removes the guard exactly", async () => {
    expect(await refused(inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/a", ref: X, stages: {} })))).toBe("resolved");
    await owner().query("INSERT INTO research_approver_roles (role_name) VALUES ($1)", [wrRole]);
    const lc = await wr!.connect();
    try { await lc.query("BEGIN"); expect(await refused(recordApprovalIn(lc, { kind: "operator_targeted", decidedBy: "listed", repository: "acme/b", ref: X, stages: {} }))).toBe("resolved"); await lc.query("COMMIT"); }
    finally { lc.release(); }
    await owner().query(readFileSync(join(REPO_ROOT, SIGNATURES_MIGRATION.rollback), "utf8")); // 0035 depends on 0034: rolled back first
    await owner().query(readFileSync(join(REPO_ROOT, APPROVALS_MIGRATION.rollback), "utf8"));
    const left = (await owner().query(`SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('research_is_approver','research_require_approver','research_require_owner')`)).rows[0].n;
    expect(left).toBe(0);
    expect((await owner().query("SELECT to_regclass('research_approver_roles') AS t")).rows[0].t).toBeNull();
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('research_approver_roles_owner_only','research_approver_roles_no_truncate','workflow_runs_research_approver','research_target_proposals_approver','research_target_decisions_approver','research_run_approvals_approver','research_target_proposals_no_truncate','research_target_decisions_no_truncate','research_run_approvals_no_truncate')")).rows[0].n).toBe(0);
  });
});

