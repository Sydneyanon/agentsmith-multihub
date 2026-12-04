import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun } from "../acquisition/step.js";
import { requireApprovalGate } from "../approvals/require-gate.js";
import { listUnapprovedResearchRuns } from "../approvals/unapproved-runs.js";
import { WorkflowWorker } from "../worker.js";
import { createTestDatabase, REPO_ROOT, runMigrate, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * The production upgrade path for migration 0034, on a THROWAWAY database: first exactly the set production has applied (every file in
 * db/migrations except 0034-0036, which includes 0049), then the real runner with the real db/migrations, as `db:migrate` would run it.
 */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const PIN = "a".repeat(40);

describe.skipIf(skipIntegration)("migration 0034: the production upgrade path", () => {
  let db: TestDatabase | undefined; let dir = "";
  afterEach(async () => { await db?.drop(); db = undefined; if (dir) rmSync(dir, { recursive: true, force: true }); dir = ""; });

  /** A copy of the repository's migrations without 0034 and the migrations that depend on it (0035, 0036, 0051): the set before the gate. */
  const withoutGate = () => {
    dir = mkdtempSync(join(tmpdir(), "mig-0034-"));
    cpSync(join(REPO_ROOT, "db", "migrations"), join(dir, "db", "migrations"), { recursive: true, filter: (src) => !src.endsWith("0034_research_approvals.sql") && !src.endsWith("0035_research_approval_signatures.sql") && !src.endsWith("0036_research_policy_approvals.sql") && !src.endsWith("0051_autopilot_starts.sql") });
    return dir;
  };
  const applied = async () => (await db!.pool.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name")).rows.map((r) => r.name);

  it("applies exactly 0034, 0035 and 0036 after 0049; the gate is then installed and mandatory, and a pre-0034 run is reported and never claimed", async () => {
    db = await createTestDatabase();
    const before = await runMigrate({ directUrl: db.url, cwd: withoutGate() });
    expect(before.code, before.stderr).toBe(0);
    const pre = await applied();
    expect(pre).toContain("0049_council.sql");
    expect(pre).not.toContain("0034_research_approvals.sql");
    await expect(requireApprovalGate(db.pool, "test")).rejects.toMatchObject({ code: "approvals_not_installed" });

    // a research run created BEFORE the gate exists (as intake could create one today)
    const legacy = await createRepositoryResearchRun(db.pool, { repository: "acme/legacy", ref: PIN }, "operator");

    const upgrade = await runMigrate({ directUrl: db.url });
    expect(upgrade.code, upgrade.stderr).toBe(0);
    expect(upgrade.stdout.trim().split("\n")).toEqual(["Applied 0034_research_approvals.sql", "Applied 0035_research_approval_signatures.sql", "Applied 0036_research_policy_approvals.sql", "Applied 0051_autopilot_starts.sql"]);
    expect(await applied()).toEqual([...pre, "0034_research_approvals.sql", "0035_research_approval_signatures.sql", "0036_research_policy_approvals.sql", "0051_autopilot_starts.sql"].sort());
    const files = readdirSync(join(REPO_ROOT, "db", "migrations")).filter((f) => f.endsWith(".sql")).sort();
    expect(await applied()).toEqual(files);

    // installed: tables and both run triggers, enabled
    await expect(requireApprovalGate(db.pool, "test")).resolves.toBeUndefined();

    // a NEW repository_research run without an approval cannot commit
    // the application refuses first; the database refuses too, whoever inserts the row (the deferred trigger, at COMMIT)
    await expect(createRepositoryResearchRun(db.pool, { repository: "acme/new", ref: PIN }, "operator")).rejects.toThrow();
    const c = await db.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('repository_research', 'queued', $1::jsonb)", [JSON.stringify({ kind: "repository", value: "acme/raw", ref: PIN })]);
      await expect(c.query("COMMIT")).rejects.toThrow(/approval_required/);
    } finally { await c.query("ROLLBACK").catch(() => undefined); c.release(); }
    expect(Number((await db.pool.query("SELECT count(*) FROM workflow_runs WHERE workflow_type = 'repository_research'")).rows[0].count)).toBe(1);

    // the pre-0034 run is listed for the operator, and a production-mode worker never claims it
    expect((await listUnapprovedResearchRuns(db.pool)).map((r) => r.id)).toEqual([legacy.runId]);
    const worker = new WorkflowWorker(db.pool, "upgrade-test", 90, 3, "require");
    expect(await worker.claimNext([ACQUIRE_STEP_KEY])).toBeNull();
    expect(await worker.claimNext([ACQUIRE_STEP_KEY], legacy.runId)).toBeNull();

    // re-running the runner is a no-op
    const again = await runMigrate({ directUrl: db.url });
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout.trim()).toBe("");
  });

  it("0051 applies alone on the set production runs today (0034-0036 and 0049 applied), keeps the switch and cap, and counts from zero", async () => {
    db = await createTestDatabase();
    const today = mkdtempSync(join(tmpdir(), "mig-0051-"));
    try {
      cpSync(join(REPO_ROOT, "db", "migrations"), join(today, "db", "migrations"), { recursive: true, filter: (src) => !src.endsWith("0051_autopilot_starts.sql") });
      expect((await runMigrate({ directUrl: db.url, cwd: today })).code).toBe(0);
    } finally { rmSync(today, { recursive: true, force: true }); }
    await db.pool.query("UPDATE autopilot_control SET daily_cap = 7, changed_by = 'test'");
    const up = await runMigrate({ directUrl: db.url });
    expect(up.code, up.stderr).toBe(0);
    expect(up.stdout.trim()).toBe("Applied 0051_autopilot_starts.sql");
    expect((await db.pool.query("SELECT enabled, daily_cap FROM autopilot_control")).rows).toEqual([{ enabled: false, daily_cap: 7 }]);
    expect((await db.pool.query("SELECT count(*)::int n FROM autopilot_starts")).rows[0].n).toBe(0);
  });

  it("the autopilot release ships 0034 and 0036 without 0035: they apply on the production set, the policy limits hold, and 0035 can follow later", async () => {
    db = await createTestDatabase();
    expect((await runMigrate({ directUrl: db.url, cwd: withoutGate() })).code).toBe(0);
    const release = mkdtempSync(join(tmpdir(), "mig-0036-"));
    try {
      cpSync(join(REPO_ROOT, "db", "migrations"), join(release, "db", "migrations"), { recursive: true, filter: (src) => !src.endsWith("0035_research_approval_signatures.sql") });
      const up = await runMigrate({ directUrl: db.url, cwd: release });
      expect(up.code, up.stderr).toBe(0);
      expect(up.stdout.trim().split("\n")).toEqual(["Applied 0034_research_approvals.sql", "Applied 0036_research_policy_approvals.sql", "Applied 0051_autopilot_starts.sql"]);
    } finally { rmSync(release, { recursive: true, force: true }); }
    await expect(requireApprovalGate(db.pool, "test")).resolves.toBeUndefined();
    expect((await db.pool.query("SELECT enabled, daily_cap FROM autopilot_control")).rows).toEqual([{ enabled: false, daily_cap: 5 }]);
    expect((await db.pool.query("SELECT to_regclass('public.research_approval_signatures') AS t")).rows[0].t).toBeNull();
    const later = await runMigrate({ directUrl: db.url });
    expect(later.code, later.stderr).toBe(0);
    expect(later.stdout.trim()).toBe("Applied 0035_research_approval_signatures.sql");
  });
});
