import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { runAutopilot } from "../autopilot/autopilot.js";
import { POLICY_VERSION } from "../autopilot/policy.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");
const TOKEN = randomBytes(36).toString("base64url");
const AUTH = { authorization: `Bearer ${TOKEN}` };

/**
 * The autopilot end to end (migration 0036 on top of 0034/0035): an official, eligible bounty with a repository verified from its official
 * page is ranked, checked by the policy, approved by policy at an exact commit, and investigated by the real pipeline, with every verdict
 * recorded; off means nothing happens, the cap holds, the same commit is never analysed twice, and the database refuses a policy decision
 * outside its limits. The autopilot runs as the database owner, as the production job does.
 */
describe.skipIf(skipIntegration)("autopilot: ranked, checked, approved by policy, investigated (real pipeline, real Postgres)", () => {
  let db: TestDatabase; let fx: GitFixture; let github: FakeSource; let programmeId = ""; let app: ReturnType<typeof buildApp>;
  const pass = (extra: Record<string, unknown> = {}) => runAutopilot({ pool: db.ownerPool, github, workerId: "autopilot-test", ...extra });
  const verdicts = async () => (await db.ownerPool.query("SELECT verdict, repository, commit_sha, rules, decision_id FROM research_policy_verdicts ORDER BY evaluated_at")).rows;

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ approvalsGate: true });
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vault" });
    github = new FakeSource(fx, { repositoryId: 4242 });
    const resolved = { projectName: { value: "Acme Vault" }, maxReward: { value: 250000 }, officialUrl: { value: "https://audits.sherlock.xyz/bug-bounties/777" }, chains: { value: ["Ethereum"] } };
    programmeId = (await db.ownerPool.query<{ id: string }>(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification)
      VALUES ('sherlock:777', 'Acme Vault', 'acme vault', $1::jsonb, 'active', 'official_confirmed') RETURNING id`, [JSON.stringify(resolved)])).rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id)
      VALUES ($1, 'acme/vault', 'https://audits.sherlock.xyz/bug-bounties/777', 'scope table', 'official_page', 'official_documentation', 'high', 'main', 4242)`, [programmeId]);
    app = buildApp({ pool: db.ownerPool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null } });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); fx?.cleanup(); await db?.drop(); });

  it("starts OFF: nothing is evaluated, approved or run", async () => {
    expect((await pass()).status).toBe("off");
    expect(await verdicts()).toEqual([]);
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n).toBe(0);
  });

  it("the hub shows the switch and the ranked queue; only the operator token can turn it on", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/autopilot" })).statusCode).toBe(401);
    const g = (await app.inject({ method: "GET", url: "/v1/autopilot", headers: AUTH })).json();
    expect(g).toMatchObject({ installed: true, policy_version: POLICY_VERSION, control: { enabled: false, daily_cap: 5, started_last_24h: 0 } });
    expect(g.queue).toEqual([expect.objectContaining({ repository: "acme/vault", project: "Acme Vault", analysed_before: false })]);
    expect((await app.inject({ method: "POST", url: "/v1/autopilot/control", headers: AUTH, payload: {} })).statusCode).toBe(400);
    const on = await app.inject({ method: "POST", url: "/v1/autopilot/control", headers: AUTH, payload: { enabled: true, note: "test" } });
    expect(on.json()).toEqual({ enabled: true, daily_cap: 5, started_last_24h: 0 });
    expect((await db.ownerPool.query("SELECT enabled, changed_by FROM autopilot_control_changes ORDER BY id DESC LIMIT 1")).rows[0]).toEqual({ enabled: true, changed_by: "owner (hub)" });
  });

  it("on: the policy passes, approves by policy at the exact commit, and the real pipeline investigates it to the dossier", async () => {
    const r = await pass();
    expect(r.status).toBe("ran");
    expect(r.evaluated).toEqual([expect.objectContaining({ repository: "acme/vault", verdict: "pass", failed: [], run_status: "succeeded" })]);
    const d = (await db.ownerPool.query("SELECT decided_by_kind, decided_by, ref, commit_binding, stages FROM research_target_decisions")).rows;
    expect(d).toEqual([{ decided_by_kind: "policy", decided_by: POLICY_VERSION, ref: fx.commitSha, commit_binding: "exact_commit", stages: { structural_analysis: true, slither_scan: false, dependencies: false, apex_shadow: false } }]);
    const v = await verdicts(); expect(v).toHaveLength(1); expect(v[0]).toMatchObject({ verdict: "pass", repository: "acme/vault", commit_sha: fx.commitSha });
    expect(v[0].rules.every((x: { passed: boolean }) => x.passed)).toBe(true);
    const run = (await db.ownerPool.query("SELECT r.status, l.bounty_program_id FROM workflow_runs r JOIN research_run_approvals a ON a.workflow_run_id = r.id JOIN bounty_research_links l ON l.workflow_run_id = r.id")).rows;
    expect(run).toEqual([{ status: "succeeded", bounty_program_id: programmeId }]);
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM hypotheses")).rows[0].n).toBeGreaterThan(5);
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM audit_events WHERE action = 'research_target.approved_by_policy'")).rows[0].n).toBe(1);
  });

  it("never analyses the same commit twice: refused with the reason, then skipped for 24 hours", async () => {
    const r = await pass();
    expect(r.evaluated).toEqual([expect.objectContaining({ repository: "acme/vault", verdict: "fail", failed: ["not_already_analysed"] })]);
    expect((await pass()).evaluated).toEqual([]);
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM workflow_runs")).rows[0].n).toBe(1);
  });

  it("the daily cap holds, and the hub shows verdicts with their run", async () => {
    await db.ownerPool.query("UPDATE autopilot_control SET daily_cap = 1, changed_by = 'test'");
    expect((await pass()).status).toBe("cap_reached");
    const g = (await app.inject({ method: "GET", url: "/v1/autopilot", headers: AUTH })).json();
    expect(g.control).toMatchObject({ enabled: true, daily_cap: 1, started_last_24h: 1 });
    expect(g.verdicts.map((x: { verdict: string; failed: string[]; run_status: string | null }) => [x.verdict, x.failed, x.run_status])).toEqual([["fail", ["not_already_analysed"], null], ["pass", [], "succeeded"]]);
  });

  it("the database refuses a policy decision outside its limits, and keeps verdicts append-only", async () => {
    const base = `INSERT INTO research_target_decisions (kind, proposal_id, bounty_program_id, decision, decided_by_kind, decided_by, repository, ref, commit_binding, stages, expires_at, decision_sha256)
      SELECT 'bounty_proposal', id, bounty_program_id, 'approved', 'policy', $1, repository, commit_sha, 'exact_commit', $2::jsonb, now() + interval '1 day', repeat('a', 64) FROM research_target_proposals LIMIT 1`;
    await expect(db.ownerPool.query(base, ["someone", JSON.stringify({ structural_analysis: true })])).rejects.toThrow(/research_target_decisions_policy_scope/);
    await expect(db.ownerPool.query(base, [POLICY_VERSION, JSON.stringify({ structural_analysis: true, slither_scan: true })])).rejects.toThrow(/research_target_decisions_policy_scope/);
    await expect(db.ownerPool.query("UPDATE research_policy_verdicts SET verdict = 'fail'")).rejects.toThrow();
    await expect(db.ownerPool.query("DELETE FROM autopilot_control")).rejects.toThrow();
  });
});
