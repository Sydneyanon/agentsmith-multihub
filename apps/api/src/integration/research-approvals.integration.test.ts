import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { createRepositoryResearchRunIn } from "../acquisition/step.js";
import type { RepositoryIdentity, ResolvedCommit } from "../acquisition/github-source.js";
import { ApprovalError } from "../approvals/gate.js";
import { decideProposal, proposeResearchTargets, recordApprovalIn, startApprovedRun } from "../approvals/store.js";
import { promoteEligibleProgrammes } from "../bounties/promote.js";
import { monitorRepositories, type MonitorSource } from "../bounties/monitor.js";
import { APPROVALS_MIGRATION, applyApprovalsDraft, SIGNATURES_MIGRATION } from "./drafts.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Step 4, workstream A, over real Postgres (as owner, and as the restricted runtime role under TEST_RUNTIME_ROLE=1): a bounty becomes a
 * research PROPOSAL; only a recorded human approval of the exact repository and commit can start ONE run, linked to the programme and
 * the approval. Draft 0034 is applied to these THROWAWAY databases only.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const X = "a".repeat(40); const Y = "b".repeat(40);
const field = (value: unknown) => ({ value, source: "immunefi", authority: 10, observedAt: "2026-11-27T00:00:00Z", conflicts: [] });
const resolved = (url: string, repos: string[]) => JSON.stringify({ projectName: field("Demo"), officialUrl: field(url), otherUrls: field(repos), maxReward: field(1_000_000), assetTypes: field(["Smart contract"]), chains: field(["Ethereum"]) });
function fakeSource(heads: Record<string, string>): MonitorSource {
  const id = (key: string): RepositoryIdentity => ({ repositoryId: 1, fullName: key, defaultBranch: "main", archived: false, fork: false });
  return { async getRepository(o, r) { return id(`${o}/${r}`); }, async resolveCommit(o, r) { const c: ResolvedCommit = { commitSha: heads[`${o}/${r}`]!, treeSha: "c".repeat(40) }; return c; } };
}
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { return e instanceof ApprovalError ? e.code : (e as { code?: string; message?: string }).code === "23514" ? /\((\w+)\)/.exec(String((e as Error).message))?.[1] ?? "23514" : String((e as Error).message); } };

describe.skipIf(skipIntegration)("research approvals: bounty -> proposal -> human approval -> one run (draft 0034)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const owner = () => db.ownerPool;
  const seed = async (key: string, repo: string, verification = "official_confirmed") => (await owner().query(
    `INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification) VALUES ($1,$2,$2,$3::jsonb,'active',$4) RETURNING id`,
    [`immunefi:${key}`, key, resolved(`https://immunefi.com/bug-bounty/${key}/information`, [`https://github.com/${repo}`]), verification])).rows[0].id as string;
  const runs = async () => Number((await owner().query("SELECT count(*)::int AS n FROM workflow_runs WHERE workflow_type = 'repository_research'")).rows[0].n);
  const call = (method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${TOKEN}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const inTx = async <T>(f: (c: import("pg").PoolClient) => Promise<T>) => { const c = await db.pool.connect(); try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } };

  beforeEach(async () => {
    db = await migratedTestDatabase();
    await applyApprovalsDraft(db);
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }) });
    await app.ready();
  });
  afterEach(async () => { await app?.close(); await db?.drop(); });

  it("end to end over HTTP: propose (idempotent, no run) -> approve the exact commit (idempotent) -> start ONE run linked to the bounty and the approval", async () => {
    const pid = await seed("vault", "acme/vault");
    const g1 = await call("POST", "/v1/research/proposals/generate", {});
    expect(g1.statusCode).toBe(200); expect(g1.json()).toMatchObject({ proposed: 1, already_proposed: 0 });
    const g2 = await call("POST", "/v1/research/proposals/generate", {});
    expect(g2.json()).toMatchObject({ proposed: 0, already_proposed: 1 });
    expect(await runs()).toBe(0); // proposals never start runs
    const list = (await call("GET", "/v1/research/proposals")).json();
    expect(list.installed).toBe(true); expect(list.items).toHaveLength(1);
    const p = list.items[0];
    expect(p).toMatchObject({ bounty_program_id: pid, repository: "acme/vault", commit_sha: null, state: "open", credibility: { eligibility_tier: "eligible", verification: "official_confirmed" } });
    expect(p.reasons.join(" ")).toMatch(/eligible/); expect(p.proposal_sha256).toMatch(/^[0-9a-f]{64}$/);

    expect((await call("POST", `/v1/research/proposals/${p.id}/decision`, { decision: "approved", decided_by: "owner" })).json()).toMatchObject({ error: "commit_required" });
    const a1 = await call("POST", `/v1/research/proposals/${p.id}/decision`, { decision: "approved", decided_by: "owner", commit: X, note: "looks right", stages: { slither_scan: true } });
    expect(a1.statusCode).toBe(201);
    const a2 = await call("POST", `/v1/research/proposals/${p.id}/decision`, { decision: "approved", decided_by: "owner", commit: X });
    expect(a2.statusCode).toBe(200); expect(a2.json()).toMatchObject({ decision_id: a1.json().decision_id, idempotent: true }); // double approve: idempotent
    expect((await call("POST", `/v1/research/proposals/${p.id}/decision`, { decision: "approved", decided_by: "owner", commit: Y })).json()).toMatchObject({ error: "already_decided" });
    expect((await call("POST", `/v1/research/proposals/${p.id}/decision`, { decision: "rejected", decided_by: "owner" })).statusCode).toBe(409);
    expect(await runs()).toBe(0); // an approval alone starts nothing

    const dec = (await owner().query("SELECT * FROM research_target_decisions WHERE id = $1", [a1.json().decision_id])).rows[0];
    expect(dec).toMatchObject({ kind: "bounty_proposal", decision: "approved", decided_by: "owner", decided_by_kind: "human", repository: "acme/vault", ref: X, commit_binding: "exact_commit", note: "looks right" });
    expect(dec.stages).toMatchObject({ structural_analysis: true, slither_scan: true, dependencies: false, apex_shadow: false });

    const s1 = await call("POST", `/v1/research/approvals/${a1.json().decision_id}/start`, { started_by: "owner" });
    expect(s1.statusCode).toBe(201);
    const runId = s1.json().run_id as string;
    const s2 = await call("POST", `/v1/research/approvals/${a1.json().decision_id}/start`, {});
    expect(s2.statusCode).toBe(200); expect(s2.json()).toMatchObject({ run_id: runId, reused: true });
    expect(await runs()).toBe(1); // no duplicate run
    const run = (await owner().query("SELECT input FROM workflow_runs WHERE id = $1", [runId])).rows[0];
    expect(run.input).toMatchObject({ value: "acme/vault", ref: X, execution_mode: "passive_only" });
    expect((await owner().query("SELECT step_key FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId])).rows.map((r) => r.step_key)).toEqual(["acquire_repository", "analyze_structure", "slither_scan", "challenge_leads", "build_dossier"]);
    expect((await owner().query("SELECT bounty_program_id, ref FROM bounty_research_links WHERE workflow_run_id = $1", [runId])).rows).toEqual([{ bounty_program_id: pid, ref: X }]);
    const ap = (await call("GET", `/v1/research/runs/${runId}/approval`)).json();
    expect(ap).toMatchObject({ status: "approved", decision: { id: a1.json().decision_id, decided_by: "owner", ref: X, proposal_id: p.id } });
    expect((await call("GET", "/v1/research/proposals?state=approved")).json().items[0]).toMatchObject({ run_id: runId, state: "approved", approved_ref: X });
    const audit = (await owner().query("SELECT action FROM audit_events WHERE entity_id IN ($1, $2, $3)", [p.id, runId, a1.json().decision_id])).rows.map((r) => r.action);
    expect(audit).toEqual(expect.arrayContaining(["research_target.proposed", "research_target.approved", "repository_research.created", "repository_research.approval_bound"]));
  });

  it("NEGATIVE: a run without an approval is refused, by the code and by the database itself", async () => {
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "test", { structuralAnalysis: true })))).toBe("approval_required");
    // a caller that bypasses the gate entirely: the deferred trigger refuses the commit
    expect(await code(inTx((c) => c.query(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'rogue')`, [JSON.stringify({ value: "acme/vault", ref: X })])))).toBe("approval_required");
    expect(await runs()).toBe(0);
    // the template intake workflow is not a repository run and is unaffected
    await owner().query(`INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('link_or_idea_intake','queued','{}'::jsonb)`);
  });

  it("NEGATIVE: an approval for commit X cannot start commit Y (or another repository, or an unapproved stage); one approval starts one run", async () => {
    await seed("vault", "acme/vault");
    const p = (await proposeResearchTargets(db.pool)).actions[0]!;
    const d = await decideProposal(db.pool, p.proposalId!, { decision: "approved", decided_by: "owner", commit: X });
    const approval = { decisionId: d.decision_id };
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: Y }, "t", { structuralAnalysis: true, approval })))).toBe("approval_commit_mismatch");
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault" }, "t", { structuralAnalysis: true, approval })))).toBe("approval_commit_mismatch");
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/other", ref: X }, "t", { structuralAnalysis: true, approval })))).toBe("approval_repository_mismatch");
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "t", { structuralAnalysis: true, slitherScan: true, approval })))).toBe("approval_stage_not_approved");
    // the database guard refuses a binding of a run for Y to the approval of X, even when the code is bypassed
    expect(await code(inTx(async (c) => {
      const r = (await c.query(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research','queued',$1::jsonb,'rogue') RETURNING id`, [JSON.stringify({ value: "acme/vault", ref: Y })])).rows[0].id;
      await c.query("INSERT INTO research_run_approvals (workflow_run_id, decision_id) VALUES ($1,$2)", [r, d.decision_id]);
    }))).toBe("approval_commit_mismatch");
    expect(await runs()).toBe(0);
    const first = await startApprovedRun(db.pool, d.decision_id, "owner");
    expect(first.reused).toBe(false);
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "t", { structuralAnalysis: true, approval })))).toBe("approval_already_used");
    expect(await runs()).toBe(1);
  });

  it("NEGATIVE: a rejected proposal cannot start a run and cannot be approved afterwards", async () => {
    await seed("vault", "acme/vault");
    const p = (await proposeResearchTargets(db.pool)).actions[0]!;
    const r = await decideProposal(db.pool, p.proposalId!, { decision: "rejected", decided_by: "owner", note: "not this one" });
    expect(r.decision).toBe("rejected");
    expect((await call("POST", `/v1/research/approvals/${r.decision_id}/start`, {})).json()).toMatchObject({ error: "approval_rejected" });
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault" }, "t", { structuralAnalysis: true, approval: { decisionId: r.decision_id } })))).toBe("approval_rejected");
    expect(await code(decideProposal(db.pool, p.proposalId!, { decision: "approved", decided_by: "owner", commit: X }))).toBe("already_decided");
    expect((await decideProposal(db.pool, p.proposalId!, { decision: "rejected", decided_by: "owner" })).idempotent).toBe(true);
    expect(await runs()).toBe(0);
  });

  it("NEGATIVE: an expired proposal cannot be approved, and an expired approval cannot start a run", async () => {
    const pid = await seed("vault", "acme/vault");
    const old = (await owner().query(`INSERT INTO research_target_proposals (bounty_program_id, repository, repository_source, scope, reasons, credibility, proposed_by, proposed_at, expires_at, proposal_sha256)
      VALUES ($1,'acme/vault','{}','{}','["x"]','{"eligibility_tier":"eligible","verification":"official_confirmed"}','test', now() - interval '40 days', now() - interval '10 days', $2) RETURNING id`, [pid, "d".repeat(64)])).rows[0].id;
    expect(await code(decideProposal(db.pool, old, { decision: "approved", decided_by: "owner", commit: X }))).toBe("proposal_expired");
    const stale = (await owner().query(`INSERT INTO research_target_decisions (kind, decision, decided_by, decided_at, repository, ref, commit_binding, expires_at, decision_sha256)
      VALUES ('operator_targeted','approved','owner', now() - interval '9 days','acme/vault',$1,'exact_commit', now() - interval '2 days',$2) RETURNING id`, [X, "e".repeat(64)])).rows[0].id;
    expect(await code(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/vault", ref: X }, "t", { structuralAnalysis: true, approval: { decisionId: stale } })))).toBe("approval_expired");
    expect(await runs()).toBe(0);
  });

  it("a proposal at a known commit (the monitor's HEAD) can only be approved for that commit; a new commit is a new proposal", async () => {
    await seed("vault", "acme/vault");
    await owner().query("INSERT INTO repository_monitors (repository, last_head_commit, last_checked_at) VALUES ('acme/vault', $1, now())", [X]);
    const p = (await proposeResearchTargets(db.pool)).actions[0]!;
    expect(p.commit).toBe(X);
    expect(await code(decideProposal(db.pool, p.proposalId!, { decision: "approved", decided_by: "owner", commit: Y }))).toBe("approval_commit_mismatch");
    expect((await decideProposal(db.pool, p.proposalId!, { decision: "approved", decided_by: "owner" })).ref).toBe(X); // the proposal's commit
    await owner().query("UPDATE repository_monitors SET last_head_commit = $1", [Y]);
    const again = await proposeResearchTargets(db.pool);
    expect(again.proposed).toBe(1); expect(again.actions[0]!.commit).toBe(Y);
  });

  it("double approval under concurrency records ONE decision", async () => {
    await seed("vault", "acme/vault");
    const p = (await proposeResearchTargets(db.pool)).actions[0]!;
    const both = await Promise.all([0, 1].map(() => decideProposal(db.pool, p.proposalId!, { decision: "approved", decided_by: "owner", commit: X })));
    expect(new Set(both.map((b) => b.decision_id)).size).toBe(1);
    expect(both.filter((b) => b.idempotent)).toHaveLength(1);
    expect(Number((await owner().query("SELECT count(*)::int AS n FROM research_target_decisions")).rows[0].n)).toBe(1);
  });

  it("manual intake keeps working and records the operator's submission as the run's human approval (exact ref; default branch disclosed)", async () => {
    const res = await call("POST", "/v1/intake", { kind: "url", value: `https://github.com/acme/vault/tree/${X}`, source: "user", analysis: { slither_scan: true } });
    expect(res.statusCode).toBe(202);
    expect(res.json().approval).toMatchObject({ kind: "manual_intake", decided_by: "operator" });
    const ap = (await call("GET", `/v1/research/runs/${res.json().id}/approval`)).json();
    expect(ap).toMatchObject({ status: "approved", decision: { kind: "manual_intake", ref: X, commit_binding: "exact_commit", decided_by_kind: "human", stages: { slither_scan: true } } });
    const def = await call("POST", "/v1/intake", { kind: "url", value: "https://github.com/acme/vault", source: "user" });
    expect((await call("GET", `/v1/research/runs/${def.json().id}/approval`)).json().decision).toMatchObject({ ref: null, commit_binding: "default_branch_resolved_at_acquisition" });
    expect(await runs()).toBe(2);
    // an idea still creates the template workflow, untouched
    expect((await call("POST", "/v1/intake", { kind: "idea", value: "look at vault rounding" })).json().workflow_type).toBe("link_or_idea_intake");
  });

  it("the bounty bridge and the repository monitor only PROPOSE where approvals exist; a targeted promotion needs an approval", async () => {
    await seed("vault", "acme/vault");
    const r = await promoteEligibleProgrammes(db.pool, { createdBy: "test" });
    expect(r).toMatchObject({ created: 0, proposed: 1 });
    expect(await runs()).toBe(0);
    expect(await code(promoteEligibleProgrammes(db.pool, { target: { programme: "immunefi:vault", repository: "acme/vault", commit: X } }))).toBe("approval_required");
    const approval = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/vault", ref: X, stages: {} }));
    const t = await promoteEligibleProgrammes(db.pool, { structuralAnalysis: true, target: { programme: "immunefi:vault", repository: "acme/vault", commit: X, approvalId: approval.decisionId } });
    expect(t.created).toBe(1); expect(await runs()).toBe(1);
    // the monitor sees a new HEAD: it proposes it to a human, it does not queue a run
    const m = await monitorRepositories(db.pool, { source: fakeSource({ "acme/vault": Y }) });
    expect(m).toMatchObject({ proposed: 1, queued: 0 });
    expect(m.checks[0]).toMatchObject({ outcome: "proposed", headCommit: Y });
    expect(await runs()).toBe(1);
    expect((await owner().query("SELECT commit_sha, proposed_by FROM research_target_proposals WHERE commit_sha = $1", [Y])).rows).toEqual([{ commit_sha: Y, proposed_by: "repo-monitor" }]);
    expect((await owner().query("SELECT last_outcome FROM repository_monitors WHERE repository = 'acme/vault'")).rows[0].last_outcome).toBe("proposed");
  });

  it("a programme that is not officially confirmed is proposed only on request, labelled with its credibility", async () => {
    await seed("rumour", "rumour/contracts", "community_reported");
    expect((await proposeResearchTargets(db.pool)).proposed).toBe(0);
    const r = await proposeResearchTargets(db.pool, { includeNeedsVerification: true });
    expect(r.proposed).toBe(1);
    expect((await owner().query("SELECT credibility->>'eligibility_tier' AS t FROM research_target_proposals")).rows[0].t).toBe("needs_verification");
  });

  it("the rollback removes exactly 0034's objects (and the gate with them)", async () => {
    const before = (await owner().query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'repository_monitors_last_outcome_check'")).rows[0].d;
    expect(before).toMatch(/proposed/);
    await owner().query(readFileSync(join(REPO_ROOT, SIGNATURES_MIGRATION.rollback), "utf8")); // 0035 depends on 0034: rolled back first
    await owner().query(readFileSync(join(REPO_ROOT, APPROVALS_MIGRATION.rollback), "utf8"));
    expect((await owner().query("SELECT to_regclass('research_target_proposals') AS a, to_regclass('research_target_decisions') AS b, to_regclass('research_run_approvals') AS c")).rows[0]).toEqual({ a: null, b: null, c: null });
    expect((await owner().query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'repository_monitors_last_outcome_check'")).rows[0].d).not.toMatch(/proposed/);
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('workflow_runs_research_approval', 'workflow_runs_research_binding')")).rows[0].n).toBe(0);
    // legacy behaviour again: the approval routes say so, intake works without an approval
    expect((await call("GET", "/v1/research/proposals")).json()).toEqual({ installed: false, items: [] });
    expect((await call("POST", "/v1/research/proposals/generate", {})).statusCode).toBe(503);
    expect((await call("POST", "/v1/intake", { kind: "url", value: "https://github.com/acme/vault", source: "user" })).statusCode).toBe(202);
  });
});
