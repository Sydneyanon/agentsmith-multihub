import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { runAutopilot, unfinishedPolicyRuns } from "../autopilot/autopilot.js";
import { investigationDecisions } from "../brain/brain.js";
import { assertIntegrationConfigured, migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
const corpus = join(__dirname, "..", "..", "..", "..", "eval", "dev", "contracts");

/**
 * A policy-approved run the autopilot started but did not finish (the process stopped, or a step's lease lapsed while it worked, as on
 * the first production Cap run) is finished by the next pass before anything new starts, without counting against the cap again; a step
 * another process still holds is left alone; and one run's error is logged without ending the pass.
 */
describe.skipIf(skipIntegration)("autopilot: resumes its own unfinished runs (real pipeline, real Postgres)", () => {
  let db: TestDatabase; let fx: GitFixture; let github: FakeSource;
  const logs: Array<Record<string, unknown>> = [];
  const pass = (extra: Record<string, unknown> = {}) => runAutopilot({ pool: db.ownerPool, github, workerId: "autopilot-test", log: (o) => logs.push(o), ...extra });
  const steps = async (runId: string) => (await db.ownerPool.query("SELECT step_key, status FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY step_key", [runId])).rows;

  beforeAll(async () => {
    assertIntegrationConfigured(); db = await migratedTestDatabase({ approvalsGate: true });
    fx = buildGitFixture(readdirSync(corpus).sort().map((n) => ({ path: `contracts/${n}`, content: readFileSync(join(corpus, n), "utf8") })), { owner: "acme", repo: "vault" });
    github = new FakeSource(fx, { repositoryId: 4242 });
    const resolved = { projectName: { value: "Acme Vault" }, maxReward: { value: 250000 }, officialUrl: { value: "https://audits.sherlock.xyz/bug-bounties/777" }, chains: { value: ["Ethereum"] } };
    const id = (await db.ownerPool.query<{ id: string }>(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification)
      VALUES ('sherlock:777', 'Acme Vault', 'acme vault', $1::jsonb, 'active', 'official_confirmed') RETURNING id`, [JSON.stringify(resolved)])).rows[0]!.id;
    await db.ownerPool.query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id)
      VALUES ($1, 'acme/vault', 'https://audits.sherlock.xyz/bug-bounties/777', 'scope table', 'official_page', 'official_documentation', 'high', 'main', 4242)`, [id]);
    await db.ownerPool.query("UPDATE autopilot_control SET enabled = true");
  });
  afterAll(async () => { fx?.cleanup(); await db?.drop(); });

  let runId = "";
  const hold = (owner: string, expires: string) => db.ownerPool.query(`UPDATE workflow_steps SET status = 'running', attempt = 1, lease_owner = $2, lease_expires_at = now() + $3::interval,
    started_at = now() - interval '20 minutes' WHERE workflow_run_id = $1 AND step_key = 'acquire_repository'`, [runId, owner, expires]);

  it("a run whose step another process still holds (live lease) is left alone", async () => {
    runId = (await pass({ execute: false })).evaluated[0]!.run_id!;
    // the Brain reads this run's recorded decision back: the policy as decider, every rule it checked, the score, and the engines not yet run
    const d = await investigationDecisions(db.pool, runId);
    expect(d.target).toMatchObject({ decision: "approved", decided_by_kind: "policy", policy: { verdict: "pass" } });
    expect(d.target!["policy"].rules.length).toBeGreaterThanOrEqual(8); expect(d.target!["policy"].rules.every((r: { rule: string; pass: boolean }) => r.rule.length > 0 && r.pass)).toBe(true);
    expect(d.target!["policy"].research_score).toBeGreaterThan(0);
    expect(d.engines.find((e) => e["step"] === "slither_scan")).toMatchObject({ ran: false, status: "not_run" }); expect(d.engines.find((e) => e["step"] === "analyze_structure")).toMatchObject({ ran: true });
    await hold("someone-else", "10 minutes");
    expect(await unfinishedPolicyRuns(db.ownerPool)).toEqual([]);
  });

  it("once that lease lapses the run is due; an error while resuming it is logged and does not end the pass", async () => {
    await hold("autopilot-gone", "-1 minute"); // what the stalled production Cap run looked like
    expect(await unfinishedPolicyRuns(db.ownerPool)).toEqual([runId]);
    const failing = new Proxy(db.ownerPool, { get(t, k) { if (k === "connect") return async () => { throw new Error("simulated connection loss"); }; const v = Reflect.get(t, k); return typeof v === "function" ? v.bind(t) : v; } });
    logs.length = 0;
    const r = await runAutopilot({ pool: failing, github, workerId: "autopilot-test", maxEvaluations: 0, log: (o) => logs.push(o) });
    expect(r.status).toBe("ran");
    expect(r.resumed).toEqual([{ run_id: runId, run_status: "error" }]);
    expect(logs.find((l) => l.msg === "autopilot_run_error")).toMatchObject({ run_id: runId, error: expect.stringContaining("simulated connection loss") });
  });

  it("the next pass finishes it before anything new, without a second approval or counting against the cap again", async () => {
    logs.length = 0;
    const r = await pass();
    expect(r.resumed).toEqual([{ run_id: runId, run_status: "succeeded" }]);
    expect(logs.map((l) => l.msg)).toContain("autopilot_run_resumed");
    expect((await steps(runId)).every((s) => s.status === "succeeded")).toBe(true);
    expect(r.evaluated).toEqual([expect.objectContaining({ repository: "acme/vault", verdict: "fail", failed: ["not_already_analysed"] })]);
    expect((await db.ownerPool.query("SELECT count(*)::int n FROM research_target_decisions WHERE decided_by_kind = 'policy'")).rows[0].n).toBe(1);
    expect(await unfinishedPolicyRuns(db.ownerPool)).toEqual([]);
  });
});
