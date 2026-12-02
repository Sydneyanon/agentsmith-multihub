/**
 * Shared by the local visual tools (hub-screenshots, hub-layout-check). Creates a disposable database on the LOOPBACK
 * Postgres named by TEST_DATABASE_URL, writes SYNTHETIC records through the real ResearchStore (nothing here is a real
 * repository or finding), serves the built hub from dist/web on an ephemeral local port, and removes everything on close.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import Fastify from "fastify";
import { chromium, type Browser } from "playwright-core";
import { registerBearerAuth } from "../apps/api/src/auth.js";
import { registerHubStatic } from "../apps/api/src/hub-static.js";
import { registerResearchRoutes } from "../apps/api/src/research-api.js";
import { registerOperationsRoutes } from "../apps/api/src/operations-api.js";
import { registerDiscoveryRoutes } from "../apps/api/src/discovery/api.js";
import { expectedMigrations, registerEngineStatusRoutes, workerApplicationName } from "../apps/api/src/engine-status.js";
import { buildProtocolModel } from "../apps/api/src/analysis/solidity/protocol-model.js";
import pg from "pg";
import { applyApprovalsDraft, applyCouncilDraft } from "../apps/api/src/integration/drafts.js";
import { registerCouncilRoutes } from "../apps/api/src/council/api.js";
import { createThread, postAiMessage, postOwnerMessage } from "../apps/api/src/council/store.js";
import { issueParticipantToken } from "../apps/api/src/council/tokens.js";
import { registerApprovalRoutes } from "../apps/api/src/approvals/api.js";
import { decideProposal, proposeResearchTargets } from "../apps/api/src/approvals/store.js";
import { assertIntegrationConfigured, migratedTestDatabase, seedRun } from "../apps/api/src/integration/harness.js";
import { ResearchFixture, VAULT } from "../apps/api/src/integration/research-helpers.js";
import { runC1C3Demonstration, type DemoRecord } from "../apps/api/src/integration/c1c3-demo.js";

const LEGACY = ["resolve_source", "identify_project", "locate_official_repositories", "establish_authorization", "map_attack_surface", "generate_hypotheses", "independent_challenge", "prepare_research_brief"];
const filler = (name: string, lines: number) => Array.from({ length: lines }, (_, i) => `// SYNTHETIC ${name} line ${i + 1}`).join("\n") + "\n";

export interface Demo {
  base: string; token: string;
  ids: { project: string; snapshot: string; hypothesis: string; span: string };
  routes: Array<[string, string]>;
  close(): Promise<void>;
}

/** SYNTHETIC Council threads (draft 0049): a finished refine round with its summary, a chat with a relayed GPT reply, a private note. */
async function seedCouncil(db: Awaited<ReturnType<typeof migratedTestDatabase>>): Promise<{ refine: string; chat: string }> {
  await applyCouncilDraft(db);
  const claude = await issueParticipantToken(db.pool, { participant: "claude", label: "SYNTHETIC claude responder" });
  const grok = await issueParticipantToken(db.pool, { participant: "grok", label: "SYNTHETIC grok responder" });
  const as = (who: "claude" | "grok", tokenId: string) => ({ author: who, channel: { kind: "token" as const, tokenId } });
  const limits = { perHour: 1000, minSecondsBetween: 0 };
  const refine = (await createThread(db.pool, { kind: "refine", title: "SYNTHETIC idea: a weekly digest of new bounty programmes", content: "SYNTHETIC idea: every Monday, a one-page digest of the programmes that appeared or changed last week, ranked. @claude @grok" })).thread.id;
  await postAiMessage(db.pool, refine, { ...as("claude", claude.token_id), content: "ADDS: rank by verified reward, not by stated reward\nStated rewards are often unverified; the digest should sort by the verification tier first (see the public feed's verification field), then by reward." }, limits);
  await postAiMessage(db.pool, refine, { ...as("grok", grok.token_id), content: "ADDS: include programmes that were delisted\nA delisting is news too: list them in a short 'gone' section so the owner does not chase a closed programme. @claude does the feed keep them?" }, limits);
  await postAiMessage(db.pool, refine, { ...as("claude", claude.token_id), content: "ADDS: a test with a frozen SYNTHETIC feed\nYes, delisted listings are marked, not deleted. A unit test over a frozen SYNTHETIC feed would pin the ordering and the 'gone' section." }, limits);
  await postAiMessage(db.pool, refine, { ...as("claude", claude.token_id), message_type: "summary", content: "## Refined idea\nA weekly SYNTHETIC digest: new and changed programmes ranked by verification tier then reward, plus a short 'gone' section.\n## Agreements\n- weekly, one page\n- verification before reward\n## Disagreements\n- delivery: Claude prefers a hub page, Grok prefers an e-mail for reach\n## Open questions\n- which day suits the owner?\n## Effort and cost\nSmall: one query and one view; no paid service.\n## Decisions\n- build the hub page now?\n- add e-mail later?" }, limits);
  const chat = (await createThread(db.pool, { kind: "chat", title: "SYNTHETIC: naming the intake queue", content: "SYNTHETIC question: what should we call the queue of imported bounty links?" })).thread.id;
  await postAiMessage(db.pool, chat, { ...as("claude", claude.token_id), content: "'Intake' matches the existing route names. <script>alert('this is shown as text')</script>" }, limits);
  await postAiMessage(db.pool, chat, { author: "gpt", channel: { kind: "owner_relay" }, content: "I would call it 'inbox': owners already know the word. @claude any objection?" }, limits);
  await postOwnerMessage(db.pool, chat, { content: "Thanks both. @grok your view?" });
  await createThread(db.pool, { kind: "chat", title: "SYNTHETIC private note", content: "SYNTHETIC: owner and Claude only.", private: true });
  return { refine, chat };
}

/** `empty: true` serves a freshly migrated database with no records at all (the honest idle Control Room). */
export async function startDemo(options: { empty?: boolean } = {}): Promise<Demo> {
  assertIntegrationConfigured();
  const token = randomBytes(36).toString("base64url");
  const db = await migratedTestDatabase();
  const fx = new ResearchFixture(db);
  const app = Fastify({ logger: false });
  try {
    registerBearerAuth(app, token);
    registerResearchRoutes(app, db.pool);
    registerDiscoveryRoutes(app, db.pool);
    registerApprovalRoutes(app, db.pool);
    registerCouncilRoutes(app, db.pool, { postLimits: { perHour: 1000, minSecondsBetween: 0 } });
    registerOperationsRoutes(app, db.pool, { workerApiEnabled: false, githubVerifierConfigured: null });
    // the demo database is labelled SYNTHETIC by the server, so every Control Room screen carries the banner
    registerEngineStatusRoutes(app, db.pool, { build: { commit: null, image: null, built_at: null, source: "none" }, dataKind: options.empty ? "test" : "synthetic", expectedMigrations: expectedMigrations() });
    registerHubStatic(app, { assetsDir: resolve("dist/web") });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const address = app.server.address();
    const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
    if (options.empty) return { base, token, ids: { project: "", snapshot: "", hypothesis: "", span: "" }, routes: [["control-idle", "#/control"]], close: async () => { await app.close(); await db.drop(); } };
    // SYNTHETIC worker session: the name a real worker uses, so presence detection is exercised (it runs nothing)
    const worker = new pg.Pool({ connectionString: db.url, max: 1, application_name: workerApplicationName("worker-a", { STRUCTURAL_ANALYSIS_ENABLED: "true" }) });
    worker.on("error", () => undefined);
    await worker.query("SELECT 1");

    async function legacy(value: string, finished: boolean) {
      const { runId, stepIds } = await seedRun(db.pool, LEGACY);
      await db.pool.query("UPDATE workflow_runs SET input = $2::jsonb, status = $3 WHERE id = $1", [runId, JSON.stringify({ kind: "idea", value, source: "user" }), finished ? "succeeded" : "running"]);
      const done = finished ? LEGACY.length : 5;
      for (let i = 0; i < done; i += 1) await db.pool.query("UPDATE workflow_steps SET status='succeeded', attempt=1, output='{\"status\":\"ok\"}'::jsonb, completed_at=now() WHERE id=$1", [stepIds[i]]);
      if (!finished) await db.pool.query("UPDATE workflow_steps SET status='running', attempt=1, lease_owner='worker-a', lease_expires_at=now()+interval '2 minutes' WHERE id=$1", [stepIds[5]]);
      await db.pool.query("INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, reason) VALUES ('user','intake.created','workflow_run',$1::text,(SELECT correlation_id FROM workflow_runs WHERE id=$1::uuid),'User submitted a research lead')", [runId]);
      await db.pool.query("INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id) VALUES ('worker-a','workflow_step.claimed','workflow_step',$1::text,(SELECT correlation_id FROM workflow_runs WHERE id=$2::uuid))", [stepIds[0], runId]);
    }
    await legacy("SYNTHETIC lead: staking vault idea", false);
    await legacy("SYNTHETIC lead: bridge audit notes", true);

    const ctx = await fx.step();
    // the fixture's run carries the structural workflow type (the snapshot, model and hypotheses belong to the T-149 lane)
    await db.ownerPool.query("UPDATE workflow_runs SET workflow_type = 'repository_research' WHERE id = $1", [ctx.runId]);
    await db.pool.query("UPDATE workflow_runs SET input = $2::jsonb, status = 'running' WHERE id = $1", [ctx.runId, JSON.stringify({ kind: "idea", value: "SYNTHETIC demo: fixture vault research run", source: "user" })]);
    const snapshotId = await fx.store.createSnapshot(ctx.lease, { repository: "synthetic/demo-vault", commitSha: fx.commit(), refName: "main", acquisitionReport: {
      // SYNTHETIC: shaped like a real acquisition report (docs/repository-acquisition.md) so the dashboard's Acquisition panel is exercised; nothing here was acquired.
      report_version: 1, tool: { name: "agentsmith-repository-acquisition", version: "5.2.0" }, acquired_at: "2026-01-02T03:04:05.000Z",
      source: { host: "github.com", full_name: "synthetic/demo-vault", requested_ref: "main", commit_sha: "0".repeat(40), tree_sha: "1".repeat(40) },
      archive: { sha256: "c".repeat(64), compressed_bytes: 18_432, uncompressed_bytes: 61_440, entries: 12 },
      completeness: { status: "partial", unrepresentable_total: 1, unrepresentable: [{ path: "docs/odd\\u{9}name.md", reason: "tab_or_newline", kind: "file", git_sha: "9".repeat(40), size: 12 }] },
      counts: { tree_entries: 12, manifest_rows: 10, stored: 9, stored_bytes: 16_000, skipped_by_reason: { oversize: 1, symlink: 1, submodule: 1 }, lfs_pointers: 1, symlinks: 1, submodules: 1, case_collisions: 0 },
      symlinks: [{ path: "docs/latest", target: "../../outside/notes.md", escapes_root: true }],
      submodules: [{ path: "lib/dep", commit_sha: "2".repeat(40), url: "https://example.invalid/dep.git" }],
      lfs_pointers: [{ path: "assets/video.bin", oid: "b".repeat(64), size: 9_000_000 }],
      verification: { method: "synthetic demo record", manifest_sha256: "d".repeat(64) },
    } });
    const files: Array<[string, string, string]> = [
      ["contracts/Vault.sol", "source", VAULT], ["contracts/Staking.sol", "source", filler("Staking", 140)], ["contracts/Bridge.sol", "source", filler("Bridge", 90)],
      ["contracts/lib/Math.sol", "source", filler("Math", 30)], ["test/Vault.t.sol", "test", filler("VaultTest", 70)], ["test/Staking.t.sol", "test", filler("StakingTest", 40)],
      ["foundry.toml", "config", filler("config", 6)], ["docs/README.md", "docs", filler("readme", 25)], ["lib/forge-std/Test.sol", "vendored", filler("forge", 160)],
    ];
    const entries = [];
    for (const [path, classification, text] of files) {
      const blob = await fx.store.putBlob(ctx.lease, Buffer.from(text, "utf8"));
      entries.push({ path, classification, sizeBytes: blob.sizeBytes, blobSha256: blob.sha256 });
    }
    entries.push({ path: "assets/video.bin", classification: "other", sizeBytes: 9_000_000, skipReason: "oversize" } as never);
    await fx.store.addSnapshotFiles(ctx.lease, snapshotId, entries as never);
    await fx.store.sealSnapshot(ctx.lease, snapshotId);
    const c = { ...ctx, snapshotId };
    fx.adopt(c);
    const call = await fx.span(c, 5); const update = await fx.span(c, 6); const fn = await fx.span(c, 4, 7);
    const stake = await fx.span(c, 20, 24, "contracts/Staking.sol"); const bridge = await fx.span(c, 10, 12, "contracts/Bridge.sol");
    const h1 = await fx.hypothesis(c, [fn, call], { claim: "withdraw() sends ETH before it reduces the caller's balance, so a receiving contract can call withdraw() again." });
    const h2 = await fx.hypothesis(c, [update], { claim: "The balance update uses unchecked arithmetic that could wrap." });
    const h3 = await fx.hypothesis(c, [stake], { claim: "Reward accrual reads a stale total supply after a transfer." });
    const h4 = await fx.hypothesis(c, [bridge], { claim: "The bridge accepts the same message id twice." });
    await fx.evaluate(c, h2, "weakens", [fn]);
    await fx.evaluate(c, h1, "inconclusive", []);
    await fx.review(h1, "operator-1", "supports", "blinded_independent_assessment");
    await fx.review(h1, "operator-1", "supports", "disclosed_adjudication");
    await fx.review(h3, "operator-1", "needs_more_evidence", "blinded_independent_assessment");
    await fx.store.withdraw("operator-1", h4, "Superseded by a narrower claim.");
    // SYNTHETIC protocol model: the real P1–P3 builder over the demo's own synthetic files, stored as the analysis step would store it
    const pm = buildProtocolModel(files.filter(([p]) => p.endsWith(".sol")).map(([path, , text]) => ({ path, text })));
    await fx.store.putBlob(ctx.lease, Buffer.from(pm.json, "utf8"));
    await db.pool.query(`INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, attempt, output, started_at, completed_at)
      VALUES ($1, 'analyze_structure', 100, 'analysis', 'succeeded', 1, $2::jsonb, now(), now())`, [ctx.runId, JSON.stringify({ protocol_model_sha256: pm.sha256, protocol_model_stored: true })]);
    // SYNTHETIC failure, so the shaped last-failure line is exercised
    const failed = await seedRun(db.pool, ["resolve_source"]);
    await db.pool.query("UPDATE workflow_runs SET status='failed', input=$2::jsonb, completed_at=now() WHERE id=$1", [failed.runId, JSON.stringify({ kind: "url", value: "https://example.invalid/SYNTHETIC-unreachable", source: "user" })]);
    await db.pool.query(`UPDATE workflow_steps SET status='failed', attempt=3, completed_at=now(), error='{"message":"SYNTHETIC: GET https://example.invalid/x failed after 3 attempts","retryable":false}'::jsonb WHERE id=$1`, [failed.stepIds[0]]);

    // SYNTHETIC research proposals (step 4): the approvals draft on this THROWAWAY database, two synthetic programmes, one approved
    await applyApprovalsDraft(db);
    const field = (value: unknown) => ({ value, source: "synthetic", authority: 10, observedAt: "2026-01-01T00:00:00Z", conflicts: [] });
    for (const [key, repo] of [["synthetic-vault", "synthetic/demo-vault"], ["synthetic-bridge", "synthetic/demo-bridge"]] as const)
      await db.ownerPool.query(`INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification) VALUES ($1,$2,$2,$3::jsonb,'active','official_confirmed')`,
        [`immunefi:${key}`, `SYNTHETIC ${key}`, JSON.stringify({ projectName: field(`SYNTHETIC ${key}`), officialUrl: field(`https://immunefi.com/bug-bounty/${key}/information`), otherUrls: field([`https://github.com/${repo}`]), maxReward: field(50_000), assetTypes: field(["Smart contract"]), chains: field(["Ethereum"]) })]);
    const proposed = await proposeResearchTargets(db.pool, { proposedBy: "agentsmith-proposer" });
    const first = proposed.actions.find((a) => a.repository === "synthetic/demo-bridge");
    if (first?.proposalId) await decideProposal(db.pool, first.proposalId, { decision: "approved", decided_by: "operator-1", commit: "3".repeat(40), note: "SYNTHETIC approval for the screenshot" });
    const list = (await (await fetch(`${base}/v1/research/projects`, { headers: { authorization: `Bearer ${token}` } })).json()) as { items: Array<{ id: string }> };
    const ids = { project: list.items[0]!.id, snapshot: snapshotId, hypothesis: h1, span: fn };
    const council = await seedCouncil(db);
    const routes: Array<[string, string]> = [
      ["council", "#/council"], ["council-refine", `#/council/${council.refine}`], ["council-chat", `#/council/${council.chat}`],
      ["control", "#/control"], ["home", "#/home"], ["projects", "#/projects"], ["project", `#/projects/${ids.project}`],
      ["repository-list", "#/repository"], ["repository", `#/repository/${snapshotId}?path=${encodeURIComponent("contracts/Vault.sol")}`],
      ["hypotheses", "#/hypotheses"], ["hypothesis", `#/hypotheses/${h1}`], ["evidence-list", "#/evidence"], ["evidence", `#/evidence/${fn}`],
      ["activity", "#/activity"], ["operations", `#/operations?run=${ctx.runId}`], ["later", "#/reviews"],
      ["investigations", `#/investigations?snapshot=${snapshotId}`], ["bounties-proposals", "#/bounties/proposals"],
    ];
    return { base, token, ids, routes, close: async () => { await worker.end(); await app.close(); await db.drop(); } };
  } catch (error) {
    await app.close(); await db.drop();
    throw error;
  }
}

/**
 * The hub over REAL persisted records of the C1-C3 demonstration (controlled, self-authored fixtures on a disposable database: the
 * shared protocol model, two engines on one investigation, dependencies acquired and refused, the APEX shadow as a measurement). Used
 * by the layout check and by the rehearsal screenshots of the coordination panels. Nothing is fetched from the network.
 */
export interface CoordinationDemo { base: string; token: string; runId: string; blockedRunId: string; routes: Array<[string, string]>; record: DemoRecord; dossierMarkdown: string; close(): Promise<void> }
export async function startCoordinationDemo(): Promise<CoordinationDemo> {
  assertIntegrationConfigured();
  const token = randomBytes(36).toString("base64url");
  const db = await migratedTestDatabase();
  const app = Fastify({ logger: false });
  try {
    // the loopback stand-in for GitHub is a test seam and is refused outside the test environment (as in scripts/c1-c3-rehearsal.ts);
    // the label is set for the demonstration only and put back afterwards
    const previous = process.env.NODE_ENV; process.env.NODE_ENV = "test";
    let demo: Awaited<ReturnType<typeof runC1C3Demonstration>>;
    try { demo = await runC1C3Demonstration(db); } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
    const { record, dossierMarkdown } = demo;
    const blockedRunId = (await db.ownerPool.query<{ id: string }>("SELECT id FROM workflow_runs WHERE input->>'value' = 'acme-labs/blocked' ORDER BY created_at LIMIT 1")).rows[0]!.id;
    registerBearerAuth(app, token);
    registerResearchRoutes(app, db.pool);
    registerDiscoveryRoutes(app, db.pool);
    registerOperationsRoutes(app, db.ownerPool, { workerApiEnabled: false, githubVerifierConfigured: null, dataKind: "test" });
    registerEngineStatusRoutes(app, db.pool, { build: { commit: null, image: null, built_at: null, source: "none" }, dataKind: "test", expectedMigrations: expectedMigrations() });
    registerHubStatic(app, { assetsDir: resolve("dist/web") });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const address = app.server.address();
    const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
    return { base, token, runId: record.run.id, blockedRunId, record, dossierMarkdown, routes: [["operations-coordination", `#/operations?run=${record.run.id}`], ["operations-coordination-blocked", `#/operations?run=${blockedRunId}`]],
      close: async () => { await app.close(); await db.drop(); } };
  } catch (error) {
    await app.close().catch(() => undefined); await db.drop();
    throw error;
  }
}

export async function launchBrowser(): Promise<Browser> {
  const executablePath = process.env.HUB_CHROMIUM_PATH ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
  return chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ["--no-sandbox"] });
}
