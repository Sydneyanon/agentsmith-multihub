import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRepositoryResearchRunIn } from "../acquisition/step.js";
import type { RepositoryIdentity, ResolvedCommit } from "../acquisition/github-source.js";
import { ApprovalError } from "../approvals/gate.js";
import { requireApprovalGate } from "../approvals/require-gate.js";
import { recordApprovalIn } from "../approvals/store.js";
import { promoteEligibleProgrammes } from "../bounties/promote.js";
import { monitorRepositories, type MonitorSource } from "../bounties/monitor.js";
import { applyApprovalsDraft } from "./drafts.js";
import { migratedTestDatabase, REPO_ROOT, restrictedMode, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Owner requirement 2026-11-30: the human-approval gate (draft 0034) is MANDATORY before any automatic research-run creator can operate,
 * and it is tested against every run-creation route, including deliberate attempts to bypass it. THROWAWAY databases only.
 */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 120_000 });
const X = "a".repeat(40); const Y = "b".repeat(40);
const field = (value: unknown) => ({ value, source: "immunefi", authority: 10, observedAt: "2026-11-27T00:00:00Z", conflicts: [] });
const resolved = (repos: string[]) => JSON.stringify({ projectName: field("Demo"), officialUrl: field("https://immunefi.com/bug-bounty/demo/information"), otherUrls: field(repos), maxReward: field(1_000_000), assetTypes: field(["Smart contract"]), chains: field(["Ethereum"]) });
let sourceCalls = 0;
const source: MonitorSource = {
  async getRepository(o, r) { sourceCalls += 1; const i: RepositoryIdentity = { repositoryId: 1, fullName: `${o}/${r}`, defaultBranch: "main", archived: false, fork: false }; return i; },
  async resolveCommit() { sourceCalls += 1; const c: ResolvedCommit = { commitSha: Y, treeSha: "c".repeat(40) }; return c; },
};
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { return e instanceof ApprovalError ? e.code : /\((\w+)\)/.exec(String((e as Error).message))?.[1] ?? String((e as Error).message); } };

describe.skipIf(skipIntegration)("the approval gate is mandatory for every automatic run creator, and every route resists bypass", () => {
  let db: TestDatabase;
  const owner = () => db.ownerPool;
  const runs = async () => Number((await owner().query("SELECT count(*)::int AS n FROM workflow_runs WHERE workflow_type = 'repository_research'")).rows[0].n);
  const seed = async () => {
    const id = (await owner().query(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification) VALUES ('immunefi:vault','vault','vault',$1::jsonb,'active','official_confirmed') RETURNING id`, [resolved(["https://github.com/acme/vault"])])).rows[0].id as string;
    return id;
  };
  const inTx = async <T>(f: (c: import("pg").PoolClient) => Promise<T>) => { const c = await db.pool.connect(); try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } };
  const cli = (script: string, args: string[]) => spawnSync(process.execPath, ["--import", "tsx", join(REPO_ROOT, "apps/api/src/bounties", script), ...args], { cwd: REPO_ROOT, encoding: "utf8", timeout: 60_000, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", DATABASE_URL: db.url, GITHUB_TOKEN: "" } });

  beforeEach(async () => { sourceCalls = 0; db = await migratedTestDatabase(); });
  afterEach(async () => { await db?.drop(); });

  describe("WITHOUT 0034: the automatic creators refuse and create nothing", () => {
    it("the guard, the bridge (untargeted) and the monitor refuse; a dry run still reports; nothing is written", async () => {
      await seed();
      expect(await code(requireApprovalGate(db.pool, "job"))).toBe("approvals_not_installed");
      expect(await code(promoteEligibleProgrammes(db.pool, { createdBy: "t" }))).toBe("approvals_not_installed");
      expect(await code(promoteEligibleProgrammes(db.pool, { createdBy: "t", maxNewRuns: 100, structuralAnalysis: true }))).toBe("approvals_not_installed");
      expect((await promoteEligibleProgrammes(db.pool, { createdBy: "t", dryRun: true })).created).toBe(0);
      expect(await code(monitorRepositories(db.pool, { source }))).toBe("approvals_not_installed");
      expect(sourceCalls).toBe(0); // refused before any network call
      expect(await runs()).toBe(0);
      expect((await owner().query("SELECT count(*)::int AS n FROM repository_monitors")).rows[0].n).toBe(0);
      expect((await owner().query("SELECT count(*)::int AS n FROM bounty_research_links")).rows[0].n).toBe(0);
    });

    it("the scheduled entry points (exactly as fleet.json runs them) exit non-zero with the reason; the bridge's --dry-run still works", async () => {
      await seed();
      const b = cli("promote-main.ts", ["--structural", "--max", "2"]);
      expect(b.status).toBe(1); expect(b.stderr + b.stdout).toMatch(/approvals_not_installed|human-approval gate/);
      const m = cli("monitor-main.ts", ["--structural", "--max", "5"]);
      expect(m.status).not.toBe(0); expect(m.stderr + m.stdout).toMatch(/approvals_not_installed|human-approval gate/);
      expect(cli("promote-main.ts", ["--dry-run"]).status).toBe(0);
      expect(await runs()).toBe(0);
    });

    it("a half-installed gate counts as not installed: tables without the trigger, or the trigger disabled", async () => {
      await applyApprovalsDraft(db);
      await requireApprovalGate(db.pool, "job"); // fully installed: passes
      await owner().query("ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approval");
      expect(await code(requireApprovalGate(db.pool, "job"))).toBe("approvals_not_installed");
      await owner().query("ALTER TABLE workflow_runs ENABLE TRIGGER workflow_runs_research_approval");
      await owner().query("DROP TRIGGER workflow_runs_research_approval ON workflow_runs");
      expect(await code(requireApprovalGate(db.pool, "job"))).toBe("approvals_not_installed");
      await db.drop(); db = await migratedTestDatabase(); await applyApprovalsDraft(db);
      await owner().query("DROP TRIGGER workflow_runs_research_binding ON workflow_runs"); // the retarget guard alone missing
      expect(await code(requireApprovalGate(db.pool, "job"))).toBe("approvals_not_installed");
    });
  });

  describe("WITH 0034: every route needs an approval, and bypass attempts fail", () => {
    beforeEach(async () => { await applyApprovalsDraft(db); });

    it("the automatic creators only PROPOSE, even when a caller sets the legacy test flag or injects its own run creator", async () => {
      await seed();
      let injected = 0;
      const createRun = (async (...a: Parameters<typeof createRepositoryResearchRunIn>) => { injected += 1; return createRepositoryResearchRunIn(...a); }) as typeof createRepositoryResearchRunIn;
      const r = await promoteEligibleProgrammes(db.pool, { createdBy: "t", legacyUngated: true, createRun, maxNewRuns: 100 });
      expect(r).toMatchObject({ created: 0, proposed: 1 }); expect(injected).toBe(0);
      await owner().query("INSERT INTO repository_monitors (repository) VALUES ('acme/vault')");
      const m = await monitorRepositories(db.pool, { source, createRun }, { legacyUngated: true, structuralAnalysis: true });
      expect(m.checked + m.proposed).toBeGreaterThan(0); expect(m.queued).toBe(0); expect(injected).toBe(0); expect(sourceCalls).toBeGreaterThan(0);
      expect(await runs()).toBe(0);
      // the scheduled entry points run (the gate is installed) and still create nothing
      expect(cli("promote-main.ts", ["--structural", "--max", "2"]).status).toBe(0);
      expect(await runs()).toBe(0);
    });

    it("every in-code creation route refuses a run without an approval: operator CLI creator, targeted promotion, discovery-style creation", async () => {
      await seed();
      expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "operator-cli", { structuralAnalysis: true })))).toBe("approval_required");
      expect(await code(promoteEligibleProgrammes(db.pool, { target: { programme: "immunefi:vault", repository: "acme/vault", commit: X } }))).toBe("approval_required");
      expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault" }, "discovery")))).toBe("approval_required");
      // a forged approval id that does not exist
      expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "x", { approval: { decisionId: "00000000-0000-0000-0000-000000000000" } })))).toMatch(/approval_not_found|approval_required|resolved/);
      expect(await runs()).toBe(0);
    });

    it("BYPASS: raw SQL inserts are refused at commit (direct, deferred-constraint games, a run linked to another run's approval)", async () => {
      const ins = (c: import("pg").PoolClient, ref = X) => c.query<{ id: string }>(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'rogue') RETURNING id`, [JSON.stringify({ value: "acme/vault", ref })]);
      expect(await code(inTx((c) => ins(c)))).toBe("approval_required");
      expect(await code(inTx(async (c) => { await c.query("SET CONSTRAINTS ALL IMMEDIATE"); await ins(c); }))).toBe("approval_required");
      expect(await code(inTx(async (c) => { await c.query("SET CONSTRAINTS workflow_runs_research_approval DEFERRED"); await ins(c); }))).toBe("approval_required");
      // one approval, one run: a second run cannot borrow the first run's approval
      const a = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/vault", ref: X, stages: {} }));
      await inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "owner", { approval: a }));
      expect(await runs()).toBe(1);
      expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "owner", { approval: a })))).not.toBe("resolved");
      expect(await code(inTx(async (c) => { const r = await ins(c); await c.query("INSERT INTO research_run_approvals (workflow_run_id, decision_id) VALUES ($1,$2)", [r.rows[0]!.id, a.decisionId]); }))).not.toBe("resolved");
      expect(await runs()).toBe(1);
    });

    it("BYPASS: an UPDATE cannot turn another workflow into a research run, or point an approved run at another repository or commit", async () => {
      const other = (await owner().query<{ id: string }>(`INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('link_or_idea_intake','queued',$1::jsonb) RETURNING id`, [JSON.stringify({ value: "acme/vault", ref: X })])).rows[0]!.id;
      expect(await code(db.pool.query("UPDATE workflow_runs SET workflow_type = 'repository_research' WHERE id = $1", [other]))).toBe("approval_required");
      expect(await runs()).toBe(0);
      const a = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/vault", ref: X, stages: {} }));
      const { runId } = await inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "owner", { approval: a }));
      expect(await code(db.pool.query(`UPDATE workflow_runs SET input = jsonb_set(input, '{ref}', to_jsonb($2::text)) WHERE id = $1`, [runId, Y]))).toBe("approval_target_changed");
      expect(await code(db.pool.query(`UPDATE workflow_runs SET input = jsonb_set(input, '{value}', '"evil/other"') WHERE id = $1`, [runId]))).toBe("approval_target_changed");
      expect(await code(db.pool.query("UPDATE workflow_runs SET workflow_type = 'link_or_idea_intake' WHERE id = $1", [runId]))).toBe("research_type_changed");
      // ordinary lifecycle updates still work
      await db.pool.query("UPDATE workflow_runs SET status = 'running' WHERE id = $1", [runId]);
      expect((await owner().query("SELECT input->>'ref' AS ref, input->>'value' AS v FROM workflow_runs WHERE id = $1", [runId])).rows[0]).toEqual({ ref: X, v: "acme/vault" });
    });

    it("BYPASS: approvals cannot be altered or deleted after the fact; the runtime role cannot switch the trigger off", async () => {
      const a = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/vault", ref: X, stages: {} }));
      const { runId } = await inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "owner", { approval: a }));
      expect(await code(db.pool.query("UPDATE research_target_decisions SET ref = $2 WHERE id = $1", [a.decisionId, Y]))).not.toBe("resolved");
      expect(await code(db.pool.query("DELETE FROM research_run_approvals WHERE workflow_run_id = $1", [runId]))).not.toBe("resolved");
      if (restrictedMode) {
        expect(await code(db.pool.query("ALTER TABLE workflow_runs DISABLE TRIGGER workflow_runs_research_approval"))).not.toBe("resolved");
        expect(await code(db.pool.query("SET session_replication_role = replica"))).not.toBe("resolved");
        expect(await code(db.pool.query("DROP TRIGGER workflow_runs_research_approval ON workflow_runs"))).not.toBe("resolved");
      }
      expect((await owner().query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'workflow_runs_research_approval' AND tgenabled <> 'D'")).rows[0].n).toBe(1);
    });
  });
});
