import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertDisposableTestDatabaseUrl, assertLoopbackDatabaseUrl } from "../db-safety.js";

/**
 * Real-Postgres test harness. Nothing here talks to a database unless
 * TEST_DATABASE_URL points at a loopback server, and every test gets its own
 * freshly created agentsmith_test_<hex> database that is dropped afterwards.
 * There is no fallback to any other database.
 */
export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
export const integrationEnabled = Boolean(process.env.TEST_DATABASE_URL);
export const integrationRequired = process.env.REQUIRE_INTEGRATION === "1";

/** Used as `describe.skipIf(skipIntegration)`; a required run with no database fails instead of skipping. */
export const skipIntegration = !integrationEnabled && !integrationRequired;

export function assertIntegrationConfigured(): void {
  if (!integrationEnabled) throw new Error("TEST_DATABASE_URL is required (a loopback Postgres) when integration tests are required");
}

export type TestDatabase = {
  url: string;
  name: string;
  /** What the code under test uses. In restricted mode (TEST_RUNTIME_ROLE=1) this connects as the least-privilege runtime role. */
  pool: pg.Pool;
  /** The owner/migration connection to this database (fixtures that need more than the runtime role may do). Same as `pool` unless restricted. */
  ownerPool: pg.Pool;
  adminPool: pg.Pool;
  /** The runtime role's name when restricted mode is on. */
  runtimeRole?: string;
  afterDrop?: () => Promise<void>;
  drop(): Promise<void>;
};

function withDatabase(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const adminUrl = process.env.TEST_DATABASE_URL;
  assertLoopbackDatabaseUrl(adminUrl);
  const name = `agentsmith_test_${randomBytes(6).toString("hex")}`;
  const url = withDatabase(adminUrl!, name);
  assertDisposableTestDatabaseUrl(url);

  const adminPool = new pg.Pool({ connectionString: adminUrl!, max: 2, connectionTimeoutMillis: 5_000 });
  adminPool.on("error", () => undefined);
  await adminPool.query(`CREATE DATABASE ${name}`);
  const pool = new pg.Pool({ connectionString: url, max: 25, connectionTimeoutMillis: 5_000 });
  pool.on("error", () => undefined); // tests terminate backends on purpose
  const db: TestDatabase = {
    url, name, pool, ownerPool: pool, adminPool,
    async drop() {
      await db.pool.end().catch(() => undefined);
      if (db.ownerPool !== db.pool) await db.ownerPool.end().catch(() => undefined);
      await adminPool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await db.afterDrop?.();
      await adminPool.end();
    },
  };
  return db;
}

export type RunResult = { code: number | null; stdout: string; stderr: string; ms: number };

/** Run the real migration runner (scripts/migrate.ts) in a child process with a scrubbed environment. */
export function runMigrate(options: { directUrl?: string; cwd?: string; extraEnv?: Record<string, string> }): Promise<RunResult> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    ...(options.directUrl === undefined ? {} : { DIRECT_DATABASE_URL: options.directUrl }),
    ...options.extraEnv,
  }; // deliberately no PGHOST/PGDATABASE/etc.: nothing ambient can redirect the connection
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(`${REPO_ROOT}node_modules/.bin/tsx`, [`${REPO_ROOT}scripts/migrate.ts`], {
      cwd: options.cwd ?? REPO_ROOT, env, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr, ms: Date.now() - started }));
  });
}

export const restrictedMode = process.env.TEST_RUNTIME_ROLE === "1";

/** Creates a login role with no privileges beyond connecting, then applies db/runtime-grants.json to it with the real script. */
export async function createRuntimeRole(db: TestDatabase): Promise<{ role: string; url: string; pool: pg.Pool }> {
  const role = `rt_${db.name.slice("agentsmith_test_".length)}`;
  const password = randomBytes(18).toString("hex");
  await db.adminPool.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
  await db.adminPool.query(`GRANT CONNECT ON DATABASE ${db.name} TO ${role}`);
  const applied = await runScript("scripts/apply-runtime-grants.ts", { DIRECT_DATABASE_URL: db.url, RUNTIME_ROLE: role });
  if (applied.code !== 0) throw new Error(`apply-runtime-grants failed: ${applied.stderr.slice(0, 600)}`);
  const u = new URL(db.url); u.username = role; u.password = password;
  const pool = new pg.Pool({ connectionString: u.toString(), max: 25, connectionTimeoutMillis: 5_000 });
  pool.on("error", () => undefined);
  return { role, url: u.toString(), pool };
}

export function runScript(script: string, env: Record<string, string>): Promise<RunResult> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(`${REPO_ROOT}node_modules/.bin/tsx`, [`${REPO_ROOT}${script}`], {
      cwd: REPO_ROOT, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env }, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = ""; let stderr = "";
    child.stdout.on("data", (c) => { stdout += c; }); child.stderr.on("data", (c) => { stderr += c; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr, ms: Date.now() - started }));
  });
}

/**
 * A throwaway database migrated with every file in db/migrations. Migration 0034 (the human-approval gate) and 0035 (its owner
 * signatures, which depend on it) are then REMOVED again with their own rollbacks unless `approvalsGate: true`: most suites exercise the
 * pipeline itself and create research runs directly, as a database before 0034 allows. The gate's own suites (research-approvals, worker-approval-gate, approval-gate-mandatory, migration-0034-upgrade)
 * keep or re-install it, so the gate is always tested against the real migration file.
 */
export async function migratedTestDatabase(opts: { approvalsGate?: boolean; collectionOnly?: boolean } = {}): Promise<TestDatabase> {
  const db = await createTestDatabase();
  const result = await runMigrate({ directUrl: db.url });
  if (result.code !== 0) {
    await db.drop();
    throw new Error(`Migrations failed in the test database: ${result.stderr.slice(0, 500)}`);
  }
  if (restrictedMode) {
    const rt = await createRuntimeRole(db);
    db.runtimeRole = rt.role;
    db.ownerPool = db.pool;
    db.pool = rt.pool;
    db.afterDrop = async () => { await db.adminPool.query(`DROP ROLE IF EXISTS ${rt.role}`).catch(() => undefined); };
  }
  // after the runtime role's grants (the grants script requires the manifest, which lists 0034's tables, to match the schema exactly)
  // 0035 (owner signatures) depends on 0034, so its rollback runs first
  // 0036 (policy approvals, the autopilot) extends 0034, so its rollback runs before 0035's and 0034's
  // Migration 0050 starts every database in collection-only mode. The suites that exercise the research pipeline need research runs, so
  // the harness switches the throwaway database to research_enabled as its owner (logged in research_mode_changes like any change);
  // the collection-only suites pass collectionOnly: true and keep the migration's default.
  if (!opts.collectionOnly) await enableResearchForTest(db.ownerPool ?? db.pool, "throwaway test database: research pipeline suites");
  // 0051 (counted autopilot starts) depends on 0036, so its rollback runs first
  if (!opts.approvalsGate) for (const f of ["0051_autopilot_starts", "0036_research_policy_approvals", "0035_research_approval_signatures", "0034_research_approvals"]) await (db.ownerPool ?? db.pool).query(readFileSync(join(REPO_ROOT, "db", "rollbacks", `${f}.rollback.sql`), "utf8"));
  return db;
}

/** The owner switches a THROWAWAY database (migration 0050 applied) to research_enabled; logged in research_mode_changes like any change. */
export async function enableResearchForTest(ownerPool: pg.Pool, note: string): Promise<void> {
  await ownerPool.query("UPDATE research_mode SET mode = 'research_enabled', changed_by = 'integration harness', changed_at = now(), note = $1", [note]);
}

/**
 * For upgrade tests on a PRE-0050 (production-shaped) throwaway database: today's code refuses to create research runs there (the research
 * mode is unreadable, so it fails closed). To write legacy research data with the real code paths, this installs 0050 from its file,
 * enables research, runs `write`, and removes 0050 again with its own rollback, so the schema and schema_migrations are as before.
 */
export async function withLegacyResearchWrites<T>(ownerPool: pg.Pool, write: () => Promise<T>): Promise<T> {
  await ownerPool.query(readFileSync(join(REPO_ROOT, "db", "migrations", "0050_research_mode.sql"), "utf8"));
  try {
    await enableResearchForTest(ownerPool, "legacy fixture on a pre-0050 schema (removed again by the 0050 rollback)");
    return await write();
  } finally {
    await ownerPool.query(readFileSync(join(REPO_ROOT, "db", "rollbacks", "0050_research_mode.rollback.sql"), "utf8"));
  }
}

/** Insert a workflow run with ordered steps; returns their ids. */
export async function seedRun(pool: pg.Pool, stepKeys: string[], runStatus = "queued"): Promise<{ runId: string; stepIds: string[] }> {
  const run = await pool.query<{ id: string }>(
    "INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('link_or_idea_intake', $1, '{}'::jsonb) RETURNING id",
    [runStatus],
  );
  const runId = run.rows[0]!.id;
  const stepIds: string[] = [];
  for (const [sequence, key] of stepKeys.entries()) {
    const step = await pool.query<{ id: string }>(
      "INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1,$2,$3,'test','{}'::jsonb) RETURNING id",
      [runId, key, sequence],
    );
    stepIds.push(step.rows[0]!.id);
  }
  return { runId, stepIds };
}

export const stepRow = async (pool: pg.Pool, id: string) =>
  (await pool.query("SELECT * FROM workflow_steps WHERE id = $1", [id])).rows[0] as Record<string, any>;
export const runRow = async (pool: pg.Pool, id: string) =>
  (await pool.query("SELECT * FROM workflow_runs WHERE id = $1", [id])).rows[0] as Record<string, any>;
export const auditCount = async (pool: pg.Pool, entityId: string, action: string) =>
  Number((await pool.query("SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = $2", [entityId, action])).rows[0]!.count);
export const expireLease = (pool: pg.Pool, stepId: string) =>
  pool.query("UPDATE workflow_steps SET lease_expires_at = now() - interval '1 minute' WHERE id = $1", [stepId]);
