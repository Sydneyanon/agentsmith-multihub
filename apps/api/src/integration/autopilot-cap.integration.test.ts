import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { approveByPolicy, decideProposal } from "../approvals/store.js";
import { readControl, runAutopilot } from "../autopilot/autopilot.js";
import { POLICY_VERSION } from "../autopilot/policy.js";
import { startAutopilotRun } from "../autopilot/starts.js";
import { canonicalJson, sha256Hex } from "../research-state.js";
import { assertIntegrationConfigured, migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");
const rules = [{ rule: "autopilot_enabled", passed: true, detail: "test" }];
const commit = (n: number) => n.toString(16).padStart(40, "a");

/**
 * Migration 0051 (registered change AC-1, docs/proposals/autopilot-cap-starts.md): the daily cap counts the runs the autopilot actually
 * starts, including a start under a REUSED approval, and the database keeps concurrent starts within the cap. Disposable Postgres only.
 */
describe.skipIf(skipIntegration)("autopilot cap: counted starts (0051)", () => {
  let db: TestDatabase; let fx: GitFixture; let github: FakeSource; let programmeId = "";
  const runs = async () => (await db.ownerPool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n as number;
  const starts = async () => (await db.ownerPool.query("SELECT decision_kind, decision_reused, run_reused, repository FROM autopilot_starts ORDER BY id")).rows;

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ approvalsGate: true });
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vault" });
    github = new FakeSource(fx, { repositoryId: 4242 });
    const resolved = { projectName: { value: "Acme Vault" }, maxReward: { value: 250000 }, officialUrl: { value: "https://audits.sherlock.xyz/bug-bounties/777" }, chains: { value: ["Ethereum"] } };
    programmeId = (await db.ownerPool.query<{ id: string }>(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification)
      VALUES ('sherlock:777', 'Acme Vault', 'acme vault', $1::jsonb, 'active', 'official_confirmed') RETURNING id`, [JSON.stringify(resolved)])).rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id)
      VALUES ($1, 'acme/vault', 'https://audits.sherlock.xyz/bug-bounties/777', 'scope table', 'official_page', 'official_documentation', 'high', 'main', 4242)`, [programmeId]);
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });
  beforeEach(async () => { await db.ownerPool.query("UPDATE autopilot_control SET enabled = true, daily_cap = 1, changed_by = 'test'"); });

  it("a start under a REUSED human approval is counted: the cap then holds (it was not counted before 0051)", async () => {
    // an earlier human approval for the very programme, repository and commit the autopilot will pin
    const content = { t: "human proposal" };
    const proposal = (await db.ownerPool.query<{ id: string }>(`INSERT INTO research_target_proposals (bounty_program_id, repository, commit_sha, repository_source, scope, reasons, credibility, proposed_by, proposed_at, expires_at, proposal_sha256)
      VALUES ($1, 'acme/vault', $2, '{"kind":"verified_mapping"}'::jsonb, '{"programme":"sherlock:777"}'::jsonb, '["test"]'::jsonb, '{"eligibility_tier":"eligible","verification":"official_confirmed"}'::jsonb, 'test', now(), now() + interval '30 days', $3) RETURNING id`,
      [programmeId, fx.commitSha, sha256Hex(canonicalJson(content))])).rows[0]!.id;
    const human = await decideProposal(db.ownerPool, proposal, { decision: "approved", decided_by: "owner", commit: fx.commitSha });
    // the old basis (policy decisions of the last 24 hours) sees nothing here
    const oldBasis = async () => (await db.ownerPool.query("SELECT count(*)::int n FROM research_target_decisions WHERE decided_by_kind = 'policy' AND decided_at > now() - interval '24 hours'")).rows[0].n;

    const r = await runAutopilot({ pool: db.ownerPool, github, workerId: "cap-test", execute: false });
    expect(r.evaluated).toEqual([expect.objectContaining({ repository: "acme/vault", verdict: "pass", start: "started" })]);
    expect(await starts()).toEqual([{ decision_kind: "human", decision_reused: true, run_reused: false, repository: "acme/vault" }]);
    expect((await db.ownerPool.query("SELECT decision_id FROM autopilot_starts")).rows[0].decision_id).toBe(human.decision_id);
    expect(await oldBasis()).toBe(0); // the undercount this migration corrects
    expect((await readControl(db.ownerPool)).startedLast24h).toBe(1);
    expect((await runAutopilot({ pool: db.ownerPool, github, workerId: "cap-test", execute: false })).status).toBe("cap_reached");
    expect(await runs()).toBe(1);
  });

  it("concurrent starts cannot exceed the cap: one starts, the other is refused and leaves no run", async () => {
    await db.ownerPool.query("UPDATE autopilot_control SET daily_cap = 2, changed_by = 'test'"); // one slot left
    const v = { policyVersion: POLICY_VERSION, programmeId, repository: "acme/vault", rules, score: 1, components: {}, explanation: ["test"] };
    const a = await approveByPolicy(db.ownerPool, { ...v, commit: commit(1) });
    const b = await approveByPolicy(db.ownerPool, { ...v, commit: commit(2) });
    const before = await runs();
    let release!: () => void; const gate = new Promise<void>((res) => { release = res; });
    // A takes the lock and holds it (before recording); B starts meanwhile and must wait, then sees the cap
    const pa = startAutopilotRun(db.ownerPool, { decisionId: a.decision_id, decisionReused: false, policyVersion: POLICY_VERSION, repository: "acme/vault", commit: commit(1) }, { beforeRecord: () => gate });
    await new Promise((res) => setTimeout(res, 300));
    const pb = startAutopilotRun(db.ownerPool, { decisionId: b.decision_id, decisionReused: false, policyVersion: POLICY_VERSION, repository: "acme/vault", commit: commit(2) });
    await new Promise((res) => setTimeout(res, 300));
    release();
    const [ra, rb] = await Promise.all([pa, pb]);
    expect(ra.status).toBe("started"); expect(rb).toMatchObject({ status: "cap_reached", started_last_24h: 2, daily_cap: 2 });
    expect(await runs()).toBe(before + 1);
    expect((await readControl(db.ownerPool)).startedLast24h).toBe(2);
  });

  it("the database itself refuses a start past the cap or with the switch off, even from raw SQL, and two raw inserts racing for one slot", async () => {
    await db.ownerPool.query("UPDATE autopilot_control SET daily_cap = 3, changed_by = 'test'"); // one slot left (2 used)
    const v = { policyVersion: POLICY_VERSION, programmeId, repository: "acme/vault", rules, score: 1, components: {}, explanation: ["test"] };
    const ids: string[] = [];
    for (const n of [3, 4]) {
      const d = await approveByPolicy(db.ownerPool, { ...v, commit: commit(n) });
      const run = (await db.ownerPool.query<{ id: string }>("SELECT a.workflow_run_id AS id FROM research_run_approvals a WHERE a.decision_id = $1", [d.decision_id])).rows[0];
      expect(run).toBeUndefined();
      ids.push(d.decision_id);
    }
    // two transactions each create a run and try to record it; the second waits on the control-row lock, then is refused
    const c1 = await db.ownerPool.connect(); const c2 = await db.ownerPool.connect();
    try {
      const { startApprovedRunIn } = await import("../approvals/store.js");
      await c1.query("BEGIN"); await c2.query("BEGIN");
      const r1 = await startApprovedRunIn(c1, ids[0]!, "raw"); const r2 = await startApprovedRunIn(c2, ids[1]!, "raw");
      const ins = (c: typeof c1, run: string, dec: string, n: number) => c.query(`INSERT INTO autopilot_starts (workflow_run_id, decision_id, decision_kind, decision_reused, run_reused, policy_version, repository, commit_sha)
        VALUES ($1, $2, 'policy', false, false, $3, 'acme/vault', $4)`, [run, dec, POLICY_VERSION, commit(n)]);
      await ins(c1, r1.run_id, ids[0]!, 3);
      const second = ins(c2, r2.run_id, ids[1]!, 4).then(() => "inserted", (e: Error) => e.message);
      await new Promise((res) => setTimeout(res, 300));
      await c1.query("COMMIT");
      expect(await second).toMatch(/autopilot_cap_reached: 3 of 3/);
      await c2.query("ROLLBACK");
    } finally { c1.release(); c2.release(); }
    expect((await readControl(db.ownerPool)).startedLast24h).toBe(3);
    const runOf = async (dec: string) => (await db.ownerPool.query("SELECT count(*)::int n FROM research_run_approvals WHERE decision_id = $1", [dec])).rows[0].n;
    expect(await runOf(ids[1]!)).toBe(0); // the refused start's run was rolled back with it

    await db.ownerPool.query("UPDATE autopilot_control SET daily_cap = 10, enabled = false, changed_by = 'test'");
    const off = await startAutopilotRun(db.ownerPool, { decisionId: ids[1]!, decisionReused: false, policyVersion: POLICY_VERSION, repository: "acme/vault", commit: commit(4) });
    expect(off.status).toBe("off");
    await expect(db.ownerPool.query(`INSERT INTO autopilot_starts (workflow_run_id, decision_id, decision_kind, decision_reused, run_reused, policy_version, repository, commit_sha)
      SELECT workflow_run_id, decision_id, 'policy', false, false, $1, 'acme/vault', $2 FROM research_run_approvals LIMIT 1`, [POLICY_VERSION, commit(9)])).rejects.toThrow(/autopilot_off|duplicate key/);
    expect(await runOf(ids[1]!)).toBe(0);
  });

  it("a recorded start is never counted twice or re-executed, and starts are immutable", async () => {
    await db.ownerPool.query("UPDATE autopilot_control SET daily_cap = 10, changed_by = 'test'");
    const d = (await db.ownerPool.query<{ decision_id: string; commit_sha: string }>("SELECT decision_id, commit_sha FROM autopilot_starts ORDER BY id LIMIT 1")).rows[0]!;
    const again = await startAutopilotRun(db.ownerPool, { decisionId: d.decision_id, decisionReused: true, policyVersion: POLICY_VERSION, repository: "acme/vault", commit: d.commit_sha });
    expect(again.status).toBe("already_started");
    expect((await readControl(db.ownerPool)).startedLast24h).toBe(3);
    await expect(db.ownerPool.query("UPDATE autopilot_starts SET started_at = now() - interval '2 days'")).rejects.toThrow();
    await expect(db.ownerPool.query("DELETE FROM autopilot_starts")).rejects.toThrow();
    await expect(db.ownerPool.query("TRUNCATE autopilot_starts")).rejects.toThrow();
  });

  it("the rollback restores the schema before 0051, and the autopilot then refuses to start uncounted runs", async () => {
    await db.ownerPool.query("UPDATE autopilot_control SET enabled = true, changed_by = 'test'");
    await db.ownerPool.query(readFileSync(join(REPO_ROOT, "db", "rollbacks", "0051_autopilot_starts.rollback.sql"), "utf8"));
    expect((await db.ownerPool.query("SELECT to_regclass('public.autopilot_starts') AS t")).rows[0].t).toBeNull();
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM pg_proc WHERE proname = 'autopilot_start_within_cap'")).rows[0].n).toBe(0);
    expect((await runAutopilot({ pool: db.ownerPool, github, workerId: "cap-test", execute: false })).status).toBe("not_installed");
  });
});
