import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRepositoryResearchRunIn } from "../acquisition/step.js";
import { FakeSource } from "../acquisition/testing/fake-source.js";
import { GitHubSource } from "../acquisition/github-source.js";
import { startLoopbackGitHub, type LoopbackGitHub } from "../acquisition/testing/loopback-github.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { buildApp } from "../app.js";
import { registerApprovalRoutes } from "../approvals/api.js";
import { recordApprovalIn } from "../approvals/store.js";
import { recordSignature } from "../approvals/signatures.js";
import { rawPublicKey, signApprovalStatement, SignedApprovalRefused, parseCanonicalStatement } from "../approvals/signed.js";
import { AuthFailureLimiter } from "../auth.js";
import { WorkerApiClient } from "../worker-api-client.js";
import { EXIT_APPROVAL_REFUSED, EXIT_REMOTE_CONFIG, executeRemoteStep, remoteStepKeys } from "../worker-remote.js";
import { mintWorkerToken } from "../worker-tokens.js";
import { approvalGatePolicy, directResearchPolicy, WorkflowWorker } from "../worker.js";
import { DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS, DIRECT_WORKER_REFUSED_STEP_KEYS, DirectResearchStepRefused, directAllowedStepKeys, directRefusedStepKeys, dispatchIntakeStep, intakeStepKeys, runIntakeWorker } from "../worker-runtime.js";
import { setOutboundFetchForTests } from "../net/outbound.js";
import { applyApprovalsDraft } from "./drafts.js";
import { migratedTestDatabase, REPO_ROOT, seedRun, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Gate 1 of 0034 on a THROWAWAY database: in production the API is the OWNER of the approval tables, so a compromised API can write a
 * forged "approved" decision and bind a run to it. Here the API (and the "attacker") use the owner connection; the remote worker holds no
 * database credential and only the owner's PUBLIC key. It must refuse, before any acquisition, every run whose approval the owner did not
 * sign for exactly that repository and commit. The repository source is a FakeSource whose `calls` record every fetch the worker makes.
 */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const GH_TOKEN = "github_pat_" + "11ABCDEFG0" + "z".repeat(72);
const OPERATOR = randomBytes(36).toString("base64url");
const corpus = join(REPO_ROOT, "eval", "dev", "contracts");
const devFiles = () => readdirSync(corpus).sort().map((f) => ({ path: `contracts/${f}`, content: readFileSync(join(corpus, f), "utf8") }));
const ownerKey = generateKeyPairSync("ed25519"); const OWNER_PUB = rawPublicKey(ownerKey.publicKey);
const attackerKey = generateKeyPairSync("ed25519"); const ATTACKER_PUB = rawPublicKey(attackerKey.publicKey);
/** the worker's configuration: production mode, the owner's public key, the analysis stages */
const WORKER_ENV = { NODE_ENV: "production", WORKER_APPROVAL_PUBLIC_KEY: OWNER_PUB, STRUCTURAL_ANALYSIS_ENABLED: "true" };

type Proc = { code: Promise<number | null>; out: () => string };
/**
 * Round 3: EVERY outbound path is replaced by a recorder that never reaches the network: the guarded outbound fetch the intake steps use
 * (net/outbound.ts; its test hook works only while NODE_ENV is exactly "test", so it is installed before a test switches NODE_ENV) and the
 * global fetch. Repository sources are FakeSource instances (their `calls` record everything). Spawned processes are only ever given runs
 * they refuse, or runs with nothing claimable.
 */
function recordAllFetches(): { requests: string[]; restore: () => void } {
  const requests: string[] = [];
  const recorder = (async (input: string | URL | Request) => { requests.push(String(input instanceof Request ? input.url : input)); throw new Error("network disabled in this test"); }) as typeof fetch;
  setOutboundFetchForTests(recorder);
  const original = globalThis.fetch; globalThis.fetch = recorder;
  return { requests, restore: () => { globalThis.fetch = original; setOutboundFetchForTests(null); } };
}
function start(script: string, env: Record<string, string>): Proc {
  const child = spawn(`${REPO_ROOT}node_modules/.bin/tsx`, [`${REPO_ROOT}${script}`], { cwd: REPO_ROOT, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; child.stdout.on("data", (c) => { out += c; }); child.stderr.on("data", (c) => { out += c; });
  return { code: new Promise((resolve) => child.on("close", (c) => resolve(c))), out: () => out };
}

describe.skipIf(skipIntegration)("gate 1: owner-signed approvals, verified by the credential-less remote worker", () => {
  let db: TestDatabase; let app: FastifyInstance; let base = ""; let gh: LoopbackGitHub; let dir = ""; const fixtures: GitFixture[] = [];
  const owner = () => db.ownerPool;
  const permissive = () => new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 });
  const inTx = async <T>(f: (c: pg.PoolClient) => Promise<T>) => { const c = await owner().connect(); try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } };

  beforeAll(async () => {
    db = await migratedTestDatabase({ approvalsGate: true }); await applyApprovalsDraft(db);
    gh = await startLoopbackGitHub(); dir = mkdtempSync(join(tmpdir(), "signed-approvals-"));
    const github = new GitHubSource({ token: GH_TOKEN, testOrigins: { api: gh.origin, archive: [gh.origin] }, requestTimeoutMs: 5000 });
    // the API on the OWNER connection, as in production; its defence-in-depth key check is off here (APPROVAL_PUBLIC_KEY unset)
    app = buildApp({ pool: owner(), apiBearerToken: OPERATOR, hubAllowedHosts: [], limiter: permissive(), engineInfo: { expectedMigrations: null }, workerApi: { reaperIntervalMs: 0, limiter: permissive(), github } });
    await app.listen({ host: "127.0.0.1", port: 0 });
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await app?.close(); await gh?.close(); for (const f of fixtures) f.cleanup(); if (dir) rmSync(dir, { recursive: true, force: true }); await db?.drop(); });

  const fixture = (repo: string) => { const fx = buildGitFixture(devFiles(), { owner: "acme", repo }); fixtures.push(fx); gh.add(fx); return fx; };
  const api = (method: "GET" | "POST", url: string, payload?: unknown) => app.inject({ method, url, headers: { authorization: `Bearer ${OPERATOR}` }, ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
  /** An approval recorded through the API's own code (honest path), and the run it starts. */
  const approvedRun = async (repository: string, commit: string) => inTx(async (c) => {
    const a = await recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository, ref: commit, stages: {} });
    const r = await createRepositoryResearchRunIn(c, { repository, ref: commit }, "owner", { structuralAnalysis: true, approval: a });
    return { ...r, decisionId: a.decisionId };
  });
  /** A COMPROMISED API: a decision written straight into the table by the owner role (the DB guards allow it), and a run bound to it. */
  const forgedRun = async (repository: string, commit: string) => inTx(async (c) => {
    const d = (await c.query<{ id: string }>(`INSERT INTO research_target_decisions (kind, decision, decided_by, repository, ref, commit_binding, stages, expires_at, decision_sha256)
      VALUES ('operator_targeted', 'approved', 'owner', $1, $2, 'exact_commit', '{"structural_analysis": true}'::jsonb, now() + interval '1 day', $3) RETURNING id`, [repository, commit, "f".repeat(64)])).rows[0]!.id;
    const r = await createRepositoryResearchRunIn(c, { repository, ref: commit }, "attacker", { structuralAnalysis: true, approval: { decisionId: d } });
    return { ...r, decisionId: d };
  });
  /** The owner's honest flow: fetch the statement from the API, sign it offline, submit the signature through the API. */
  const ownerSigns = async (decisionId: string) => {
    const st = await api("GET", `/v1/research/approvals/${decisionId}/statement`); expect(st.statusCode, st.body).toBe(200);
    const { statement } = st.json() as { statement: string };
    const signature = signApprovalStatement(parseCanonicalStatement(statement), ownerKey.privateKey);
    const r = await api("POST", `/v1/research/approvals/${decisionId}/signature`, { statement, signature, public_key: OWNER_PUB, submitted_by: "owner" });
    expect(r.statusCode, r.body).toBe(201);
    return { statement, signature };
  };
  /** The owner role (compromised API) writes any signature row it likes, with 0035's insert guard switched off as only the owner can. */
  const plantSignature = async (decisionId: string, statement: string, signature: string, publicKey = OWNER_PUB) => {
    await owner().query("ALTER TABLE research_approval_signatures DISABLE TRIGGER research_approval_signatures_before_insert");
    try { await owner().query("INSERT INTO research_approval_signatures (decision_id, statement, signature, public_key, submitted_by) VALUES ($1, $2, $3, $4, 'attacker')", [decisionId, statement, signature, publicKey]); }
    finally { await owner().query("ALTER TABLE research_approval_signatures ENABLE TRIGGER research_approval_signatures_before_insert"); }
  };
  const clientFor = async (runId: string) => new WorkerApiClient({ baseUrl: base, token: (await mintWorkerToken(owner(), { runId, createdBy: "operator@test" })).token, backoffMs: 1, attempts: 3 });
  const runState = async (runId: string) => ({
    run: (await owner().query("SELECT status FROM workflow_runs WHERE id = $1", [runId])).rows[0].status as string,
    steps: (await owner().query("SELECT step_key, status, error->>'message' AS message, error->>'retryable' AS retryable FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId])).rows,
    snapshots: Number((await owner().query("SELECT count(*) FROM repo_snapshots WHERE workflow_run_id = $1", [runId])).rows[0].count),
    uploads: Number((await owner().query("SELECT count(*) FROM worker_blob_uploads WHERE workflow_run_id = $1", [runId])).rows[0].count),
  });
  const blobs = async () => Number((await owner().query("SELECT count(*) FROM research_blobs")).rows[0].count);
  /** One claimed step through the worker's own handler; returns the refusal code (or "ok") and what the worker fetched. */
  async function workerTries(runId: string, source: FakeSource): Promise<string> {
    const c = await clientFor(runId);
    const step = await c.claimNext(remoteStepKeys(WORKER_ENV)); expect(step).not.toBeNull();
    try { await executeRemoteStep(c, "signed-test", step!, { source, env: WORKER_ENV }); return "ok"; }
    catch (e) { if (e instanceof SignedApprovalRefused) { await c.fail(step!.id, e.message, false); return e.code; } throw e; }
  }

  let genuine: { decisionId: string; runId: string; statement: string; signature: string; commit: string } | undefined;

  it("(a) a properly signed approval lets the remote worker run its steps (acquisition, then the analysis on the sealed snapshot)", async () => {
    const fx = fixture("signed");
    const run = await approvedRun("acme/signed", fx.commitSha);
    const { statement, signature } = await ownerSigns(run.decisionId);
    genuine = { decisionId: run.decisionId, runId: run.runId, statement, signature, commit: fx.commitSha };
    const source = new FakeSource(fx);
    const c = await clientFor(run.runId);
    for (const expected of ["acquire_repository", "analyze_structure"]) {
      const step = await c.claimNext(remoteStepKeys(WORKER_ENV)); expect(step?.step_key).toBe(expected);
      await executeRemoteStep(c, "signed-test", step!, { source, env: WORKER_ENV });
    }
    const s = await runState(run.runId);
    expect(s.steps.slice(0, 2).map((x: { status: string }) => x.status)).toEqual(["succeeded", "succeeded"]);
    expect(s.snapshots).toBe(1);
    expect(source.calls.some((x) => x.startsWith("archive:"))).toBe(true);
    // the worker asked for the signature before each step (audited like every worker-API call)
    expect(Number((await owner().query("SELECT count(*) FROM audit_events WHERE action = 'worker_api.accepted' AND payload->>'operation' = 'run_signature' AND payload->>'run_id' = $1", [run.runId])).rows[0].count)).toBe(2);
    expect(Number((await owner().query("SELECT count(*) FROM audit_events WHERE action = 'research_target.approval_signed' AND entity_id = $1", [run.decisionId])).rows[0].count)).toBe(1);
  });

  it("(b) a decision forged by the OWNER role is refused before any acquisition: no signature, or a signature over another repository/commit", async () => {
    expect(genuine).toBeDefined();
    const before = await blobs();
    // b1: no signature at all
    const fx1 = fixture("forged-unsigned");
    const r1 = await forgedRun("acme/forged-unsigned", fx1.commitSha); const s1 = new FakeSource(fx1);
    expect(await workerTries(r1.runId, s1)).toBe("approval_unsigned");
    // b2: the owner's genuine signature (for acme/signed) copied onto the forged decision, under a statement written for the forged target
    const fx2 = fixture("forged-copied");
    const r2 = await forgedRun("acme/forged-copied", fx2.commitSha); const s2 = new FakeSource(fx2);
    const lie = genuine!.statement.replace(genuine!.decisionId, r2.decisionId).replace("acme/signed", "acme/forged-copied").replace(genuine!.commit, fx2.commitSha);
    await owner().query("INSERT INTO research_approval_signatures (decision_id, statement, signature, public_key, submitted_by) VALUES ($1, $2, $3, $4, 'attacker')", [r2.decisionId, lie, genuine!.signature, OWNER_PUB]); // passes 0035's guard
    expect(await workerTries(r2.runId, s2)).toBe("approval_signature_invalid");
    // b3: the genuine statement and signature, verbatim (the API echoes the signed repository and commit; the worker does not use them)
    const fx3 = fixture("forged-verbatim");
    const r3 = await forgedRun("acme/forged-verbatim", fx3.commitSha); const s3 = new FakeSource(fx3);
    await plantSignature(r3.decisionId, genuine!.statement, genuine!.signature);
    expect(await workerTries(r3.runId, s3)).toBe("approval_repository_mismatch");
    // b4: a valid signature by a key the worker does not trust (the attacker's own key)
    const fx4 = fixture("forged-ownkey");
    const r4 = await forgedRun("acme/forged-ownkey", fx4.commitSha); const s4 = new FakeSource(fx4);
    const own = (await api("GET", `/v1/research/approvals/${r4.decisionId}/statement`)).json() as { statement: string };
    const r = await api("POST", `/v1/research/approvals/${r4.decisionId}/signature`, { statement: own.statement, signature: signApprovalStatement(parseCanonicalStatement(own.statement), attackerKey.privateKey), public_key: ATTACKER_PUB, submitted_by: "attacker" });
    expect(r.statusCode, r.body).toBe(201); // the API (without APPROVAL_PUBLIC_KEY) accepts any self-consistent signature: the worker decides
    expect(await workerTries(r4.runId, s4)).toBe("approval_unknown_key");

    for (const [run, source] of [[r1, s1], [r2, s2], [r3, s3], [r4, s4]] as const) {
      expect(source.calls, run.runId).toEqual([]); // the worker fetched NOTHING
      const s = await runState(run.runId);
      expect([s.snapshots, s.uploads]).toEqual([0, 0]);
      expect(s.steps[0]).toMatchObject({ step_key: "acquire_repository", status: "failed", retryable: "false" });
      expect(s.steps[0].message).toMatch(/^signed approval refused \(approval_/);
      expect(s.run).toBe("failed");
    }
    expect(await blobs()).toBe(before);
  });

  it("(c) a valid signature for commit A cannot be replayed onto a run for commit B, or for another repository", async () => {
    expect(genuine).toBeDefined();
    // another commit of the same repository
    const fxB = buildGitFixture([...devFiles(), { path: "contracts/Extra.sol", content: "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\ncontract Extra {}\n" }], { owner: "acme", repo: "signed" });
    fixtures.push(fxB); expect(fxB.commitSha).not.toBe(genuine!.commit);
    const rB = await forgedRun("acme/signed", fxB.commitSha); const sB = new FakeSource(fxB);
    await plantSignature(rB.decisionId, genuine!.statement, genuine!.signature);
    expect(await workerTries(rB.runId, sB)).toBe("approval_commit_mismatch");
    // another repository at the very same commit id
    const rO = await forgedRun("acme/other", genuine!.commit); const sO = new FakeSource(fixture("other"));
    await plantSignature(rO.decisionId, genuine!.statement, genuine!.signature);
    expect(await workerTries(rO.runId, sO)).toBe("approval_repository_mismatch");
    // nor can the genuine approval itself start a second run (one run per approval), so its signature covers exactly one run
    await expect(inTx((c) => createRepositoryResearchRunIn(c, { repository: "acme/other", ref: genuine!.commit }, "attacker", { structuralAnalysis: true, approval: { decisionId: genuine!.decisionId } }))).rejects.toThrow();
    for (const [run, source] of [[rB, sB], [rO, sO]] as const) {
      expect(source.calls).toEqual([]);
      const s = await runState(run.runId); expect([s.snapshots, s.uploads, s.run]).toEqual([0, 0, "failed"]);
    }
  });

  it("the API's defence in depth: it records only a statement that describes the approval and a signature that verifies; rows are immutable", async () => {
    const run = await approvedRun("acme/depth", "d".repeat(40));
    const { statement } = (await api("GET", `/v1/research/approvals/${run.decisionId}/statement`)).json() as { statement: string };
    const sig = signApprovalStatement(parseCanonicalStatement(statement), ownerKey.privateKey);
    const other = genuine!.statement; const otherSig = genuine!.signature;
    expect((await api("POST", `/v1/research/approvals/${run.decisionId}/signature`, { statement: other, signature: otherSig, public_key: OWNER_PUB, submitted_by: "x" })).statusCode).toBe(409); // another approval's statement
    expect((await api("POST", `/v1/research/approvals/${run.decisionId}/signature`, { statement, signature: otherSig, public_key: OWNER_PUB, submitted_by: "x" })).statusCode).toBe(400); // does not verify
    expect((await api("POST", `/v1/research/approvals/${run.decisionId}/signature`, { statement: JSON.stringify(JSON.parse(statement), null, 1), signature: sig, public_key: OWNER_PUB, submitted_by: "x" })).statusCode).toBe(400); // not canonical
    // with the owner key configured on the API (APPROVAL_PUBLIC_KEY), another key is refused even when its signature verifies
    const strict = Fastify(); registerApprovalRoutes(strict, owner(), { APPROVAL_PUBLIC_KEY: OWNER_PUB });
    try {
      const bad = await strict.inject({ method: "POST", url: `/v1/research/approvals/${run.decisionId}/signature`, payload: { statement, signature: signApprovalStatement(parseCanonicalStatement(statement), attackerKey.privateKey), public_key: ATTACKER_PUB, submitted_by: "x" } });
      expect(bad.statusCode, bad.body).toBe(400); expect(bad.json().message).toMatch(/configured owner key/);
      const good = await strict.inject({ method: "POST", url: `/v1/research/approvals/${run.decisionId}/signature`, payload: { statement, signature: sig, public_key: OWNER_PUB, submitted_by: "owner" } });
      expect(good.statusCode, good.body).toBe(201);
    } finally { await strict.close(); }
    // the runtime role (restricted mode) may record one too: SELECT/INSERT and listed as an approver
    expect((await recordSignature(db.pool, run.decisionId, { statement, signature: sig, public_key: OWNER_PUB, submitted_by: "runtime" })).signature_id).toMatch(/^[0-9a-f-]{36}$/);
    // 0035's guards: append-only, and a row must describe its decision
    await expect(owner().query("UPDATE research_approval_signatures SET submitted_by = 'x'")).rejects.toThrow();
    await expect(owner().query("DELETE FROM research_approval_signatures")).rejects.toThrow();
    await expect(owner().query("INSERT INTO research_approval_signatures (decision_id, statement, signature, public_key, submitted_by) VALUES ($1, $2, $3, $4, 'x')", [run.decisionId, other, otherSig, OWNER_PUB])).rejects.toThrow(/statement_mismatch/);
    // an approval that names no exact commit cannot be signed
    const branch = await inTx((c) => recordApprovalIn(c, { kind: "operator_targeted", decidedBy: "owner", repository: "acme/branch", ref: "main", stages: {} }));
    expect((await api("GET", `/v1/research/approvals/${branch.decisionId}/statement`)).statusCode).toBe(400);
  });

  it("(d) the worker PROCESS refuses to start without a public key in production (exit 64), and stops with exit 79 on a refused approval", async () => {
    const fx = fixture("process");
    const run = await forgedRun("acme/process", fx.commitSha);
    const { token, tokenId } = await mintWorkerToken(owner(), { runId: run.runId, createdBy: "operator@test" });
    /** D6: the token in a file (each start unlinks it, so each start gets its own) */
    const withToken = () => { const f = join(dir, randomUUID()); writeFileSync(f, `${token}\n`, { mode: 0o600 }); return f; };
    const remote = (extra: Record<string, string>) => ({ WORKER_STORE: "api", WORKER_API_URL: base, WORKER_API_TOKEN_FILE: withToken(), ...extra });
    for (const extra of [{ NODE_ENV: "production" }, { NODE_ENV: "production", WORKER_ALLOW_UNSIGNED_APPROVALS: "true" }, { NODE_ENV: "test" }, { NODE_ENV: "production", WORKER_APPROVAL_PUBLIC_KEY: "not-a-key" }]) {
      const p = start("apps/api/src/worker-main.ts", remote(extra));
      expect(await p.code, p.out()).toBe(EXIT_REMOTE_CONFIG);
      expect(p.out()).toMatch(/WORKER_APPROVAL_PUBLIC_KEY/);
    }
    // nothing reached the API: the refusal happens before any request
    expect(Number((await owner().query("SELECT count(*) FROM audit_events WHERE action LIKE 'worker\\_api.%' AND payload->>'token_id' = $1", [tokenId])).rows[0].count)).toBe(0);
    // with the key, the worker process claims, verifies, refuses (no signature), records the failure and exits 79, having fetched nothing
    const spec = join(dir, "fixture.json"); writeFileSync(spec, JSON.stringify({ owner: "acme", repo: "process", files: devFiles() }));
    const child = start("apps/api/src/integration/remote-worker-child.ts", { ...remote({ NODE_ENV: "production", WORKER_APPROVAL_PUBLIC_KEY: OWNER_PUB, STRUCTURAL_ANALYSIS_ENABLED: "true" }), REMOTE_CHILD_FIXTURE: spec });
    expect(await child.code, child.out()).toBe(EXIT_APPROVAL_REFUSED);
    expect(child.out()).toContain('"stop":"approval_refused"'); expect(child.out()).toContain('"detail":"approval_unsigned"'); expect(child.out()).toContain('"source_calls":[]');
    const s = await runState(run.runId); expect([s.snapshots, s.uploads, s.run, s.steps[0].status]).toEqual([0, 0, "failed", "failed"]);
  });

  it("R4: in production the DIRECT-database worker (which cannot verify signatures) never claims a repository_research step, and refuses a scoped one (exit 79)", async () => {
    expect(directResearchPolicy({ NODE_ENV: "production" })).toBe("refuse");
    expect(directResearchPolicy({ NODE_ENV: "production", HUB_REQUIRE_APPROVAL_GATE: "false" })).toBe("refuse");
    expect(directResearchPolicy({ NODE_ENV: "test" })).toBe("claim");
    const fx = fixture("direct");
    const run = await approvedRun("acme/direct", fx.commitSha); await ownerSigns(run.decisionId); // even a properly signed run
    const production = new WorkflowWorker(owner(), "direct-production", 30, 3, "require", directRefusedStepKeys({ NODE_ENV: "production" }));
    expect(await production.claimNext(undefined, run.runId)).toBeNull();
    expect(await production.claimNext(["acquire_repository"])).toBeNull();
    // other workflows are still claimed by the production direct worker
    const intake = await seedRun(owner(), ["resolve_source"]);
    expect((await production.claimNext(["resolve_source"], intake.runId))?.workflow_run_id).toBe(intake.runId);
    // the process: scoped to a research run in production, it refuses to start, having claimed nothing
    const p = start("apps/api/src/worker-main.ts", { NODE_ENV: "production", DATABASE_URL: db.url, DATABASE_SSL_VERIFY: "false", HUB_REQUIRE_RESTRICTED_DB_ROLE: "false", WORKER_ONLY_RUN_ID: run.runId });
    expect(await p.code, p.out()).toBe(79);
    expect(p.out()).toContain("direct_worker_research_refused");
    expect((await owner().query("SELECT status FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence LIMIT 1", [run.runId])).rows[0].status).toBe("queued");
    // outside production (tests, local rehearsals) the direct worker still claims it
    expect((await new WorkflowWorker(owner(), "direct-test", 30, 3, "require", directRefusedStepKeys({ NODE_ENV: "test" })).claimNext(undefined, run.runId))?.workflow_run_id).toBe(run.runId);
  });

  it("NEW-1: a research step in a RELABELLED run (workflow_type not repository_research) is never claimed or executed by the production direct worker", async () => {
    const B = "b".repeat(40);
    // the owner role (a compromised API) writes an acquisition step into a run it labels as intake: no approval, no signature
    const relabelled = (await owner().query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('link_or_idea_intake', 'queued', '{}'::jsonb) RETURNING id")).rows[0]!.id;
    const stepId = (await owner().query<{ id: string }>(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, 'acquire_repository', 0, 'repository_acquirer', $2::jsonb) RETURNING id`,
      [relabelled, JSON.stringify({ repository: "evil/unsigned", ref: B })])).rows[0]!.id;
    const PROD = { NODE_ENV: "production", STRUCTURAL_ANALYSIS_ENABLED: "true", DEPENDENCY_ACQUISITION_ENABLED: "true", ENGINE_LOOP_ENABLED: "true" };
    for (const k of ["acquire_repository", "acquire_dependencies", "analyze_structure", "slither_scan", "challenge_leads", "build_dossier", "apex_shadow"]) expect(directRefusedStepKeys(PROD), k).toContain(k);
    expect(directRefusedStepKeys({ NODE_ENV: "test" })).toEqual([]);
    const w = new WorkflowWorker(owner(), "direct-production", 30, 3, approvalGatePolicy(PROD), directRefusedStepKeys(PROD));
    expect(await w.claimNext(intakeStepKeys(PROD), relabelled)).toBeNull();
    // the production direct-worker LOOP, scoped to that run: it claims nothing and asks GitHub for nothing
    const source = new FakeSource(fixture("relabel-bystander"));
    const net = recordAllFetches();
    const saved = process.env.NODE_ENV; process.env.NODE_ENV = "production";
    const ac = new AbortController(); setTimeout(() => ac.abort(), 1500);
    try { await runIntakeWorker(owner(), "direct-prod-loop", ac.signal, { onlyRunId: relabelled, pollMs: 50, source }); }
    finally { if (saved === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved; net.restore(); }
    expect(net.requests).toEqual([]);
    expect(source.calls).toEqual([]);
    expect((await owner().query("SELECT status, attempt FROM workflow_steps WHERE id = $1", [stepId])).rows[0]).toEqual({ status: "queued", attempt: 0 });
    // second layer: the dispatcher itself refuses a research step key in production, before any handler or fetch
    const claimed = { id: stepId, workflow_run_id: relabelled, step_key: "acquire_repository", sequence: 0, role: "repository_acquirer", attempt: 1, input: { repository: "evil/unsigned", ref: B }, correlation_id: "x" };
    const direct = new WorkflowWorker(owner(), "direct-dispatch", 30, 3, "auto");
    await expect(dispatchIntakeStep(owner(), direct, claimed, { workerId: "direct-dispatch", source }, PROD)).rejects.toBeInstanceOf(DirectResearchStepRefused);
    for (const key of ["acquire_dependencies", "analyze_structure", "slither_scan", "apex_shadow"]) await expect(dispatchIntakeStep(owner(), direct, { ...claimed, step_key: key }, { workerId: "d", source }, PROD), key).rejects.toBeInstanceOf(DirectResearchStepRefused);
    expect(source.calls).toEqual([]);
    // the process scoped to the relabelled run refuses to start (exit 79)
    const p = start("apps/api/src/worker-main.ts", { NODE_ENV: "production", DATABASE_URL: db.url, DATABASE_SSL_VERIFY: "false", HUB_REQUIRE_RESTRICTED_DB_ROLE: "false", WORKER_ONLY_RUN_ID: relabelled });
    expect(await p.code, p.out()).toBe(79); expect(p.out()).toContain("direct_worker_research_refused");
    // intake bookkeeping steps are still the direct worker's job in production
    const intake = await seedRun(owner(), ["resolve_source"]);
    expect((await w.claimNext(intakeStepKeys(PROD), intake.runId))?.workflow_run_id).toBe(intake.runId);
  });

  it("NEW-3: in production the direct worker runs ONLY allow-listed steps: a relabelled intake run naming evil/unsigned fetches nothing", async () => {
    const PROD = { NODE_ENV: "production", STRUCTURAL_ANALYSIS_ENABLED: "true", DEPENDENCY_ACQUISITION_ENABLED: "true", ENGINE_LOOP_ENABLED: "true" };
    // fail closed: anything but exactly "development" or "test" is production, an unset NODE_ENV included
    for (const env of [{}, { NODE_ENV: "" }, { NODE_ENV: "staging" }, { NODE_ENV: "Production" }, { NODE_ENV: "dev" }]) expect(directResearchPolicy(env), JSON.stringify(env)).toBe("refuse");
    for (const env of [{ NODE_ENV: "development" }, { NODE_ENV: "test" }]) { expect(directResearchPolicy(env)).toBe("claim"); expect(directAllowedStepKeys(env)).toBeNull(); }
    expect(directAllowedStepKeys(PROD)).toEqual(["resolve_source", "establish_authorization", "generate_hypotheses", "independent_challenge", "prepare_research_brief"]);
    for (const k of DIRECT_WORKER_REFUSED_STEP_KEYS) expect(DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS, k).not.toContain(k); // the allow-list subsumes the refused list
    // the reproduction: an identified evil/unsigned (as if identify_project had succeeded) and a queued locate_official_repositories step
    const repro = async (runStatus = "queued") => {
      const run = (await owner().query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('source_intake', $1, '{}'::jsonb) RETURNING id", [runStatus])).rows[0]!.id;
      await owner().query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, input, output, completed_at) VALUES ($1, 'identify_project', 0, 'r', 'succeeded', '{}'::jsonb, $2::jsonb, now())`,
        [run, JSON.stringify({ status: "identified", repository: { full_name: "evil/unsigned", default_branch: "main" } })]);
      const step = (await owner().query<{ id: string }>(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input) VALUES ($1, 'locate_official_repositories', 1, 'r', '{}'::jsonb) RETURNING id`, [run])).rows[0]!.id;
      return { run, step };
    };
    const r = await repro();
    const net = recordAllFetches();
    const source = new FakeSource(fixture("new3-bystander"));
    try {
      const w = new WorkflowWorker(owner(), "direct-production", 30, 3, approvalGatePolicy(PROD), directRefusedStepKeys(PROD), directAllowedStepKeys(PROD));
      expect(await w.claimNext(intakeStepKeys(PROD), r.run)).toBeNull();
      // the production loop scoped to it: nothing claimed, nothing requested
      const saved = process.env.NODE_ENV; process.env.NODE_ENV = "production";
      const ac = new AbortController(); setTimeout(() => ac.abort(), 1500);
      try { await runIntakeWorker(owner(), "direct-prod-loop", ac.signal, { onlyRunId: r.run, pollMs: 50, source }); }
      finally { if (saved === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved; }
      expect((await owner().query("SELECT status, attempt FROM workflow_steps WHERE id = $1", [r.step])).rows[0]).toEqual({ status: "queued", attempt: 0 });
      // the dispatcher refuses EVERY step key that is not allow-listed (whatever the switches), before any handler runs
      const all = [...new Set([...intakeStepKeys(PROD), "identify_project", "locate_official_repositories", "map_attack_surface", "monitor_source", "some_future_step"])];
      const claimed = { id: r.step, workflow_run_id: r.run, step_key: "locate_official_repositories", sequence: 1, role: "r", attempt: 1, input: {}, correlation_id: "x" };
      const direct = new WorkflowWorker(owner(), "direct-dispatch", 30, 3, "auto");
      const refusedKeys: string[] = [];
      for (const key of all.filter((k) => !DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS.includes(k))) {
        await expect(dispatchIntakeStep(owner(), direct, { ...claimed, step_key: key }, { workerId: "d", source }, PROD), key).rejects.toBeInstanceOf(DirectResearchStepRefused);
        refusedKeys.push(key);
      }
      expect(refusedKeys).toEqual(expect.arrayContaining(["identify_project", "locate_official_repositories", "map_attack_surface", "monitor_source", "acquire_repository"]));
      expect(net.requests).toEqual([]); expect(source.calls).toEqual([]);
      // an allow-listed step is still claimed in production
      const ok = await seedRun(owner(), ["resolve_source"]);
      expect((await w.claimNext(intakeStepKeys(PROD), ok.runId))?.step_key).toBe("resolve_source");
    } finally { net.restore(); }
    // the process scoped to such a run refuses to start (exit 79); the run here is already cancelled, so nothing is claimable either way
    const c = await repro("cancelled");
    const p = start("apps/api/src/worker-main.ts", { NODE_ENV: "production", DATABASE_URL: db.url, DATABASE_SSL_VERIFY: "false", HUB_REQUIRE_RESTRICTED_DB_ROLE: "false", WORKER_ONLY_RUN_ID: c.run, WORKER_EXIT_WHEN_RUN_DONE: "true" });
    expect(await p.code, p.out()).toBe(79); expect(p.out()).toContain("direct_worker_research_refused");
    // and with NODE_ENV unset (fail closed) as well
    const u = start("apps/api/src/worker-main.ts", { DATABASE_URL: db.url, DATABASE_SSL_VERIFY: "false", HUB_REQUIRE_RESTRICTED_DB_ROLE: "false", WORKER_ONLY_RUN_ID: c.run, WORKER_EXIT_WHEN_RUN_DONE: "true" });
    expect(await u.code, u.out()).toBe(79);
  });
});
