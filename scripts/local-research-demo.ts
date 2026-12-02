/**
 * LOCAL END-TO-END RESEARCH RUN of a REAL public repository, with real processes, on a DISPOSABLE database (never production):
 *
 *   disposable Postgres database (migrated) -> the real API process (server.ts, worker API on its private listener) ->
 *   HTTP POST /v1/intake of the repository URL pinned to a commit -> a run-scoped worker token minted through the API ->
 *   the option-D remote worker process (WORKER_STORE=api, no database credential, STRUCTURAL_ANALYSIS_ENABLED=true) ->
 *   acquire_repository -> analyze_structure -> challenge_leads -> build_dossier -> everything read back through the HTTP API ->
 *   hub screenshots in Chromium (the token typed into the unlock screen).
 *
 * The repository content is REAL (a local git clone, at the pinned commit), but it is SERVED BY A LOCAL GITHUB STAND-IN
 * (acquisition/testing/loopback-github.ts) because the session proxy refuses api.github.com and codeload.github.com. The production
 * GitHubSource runs unchanged against it, in the worker (acquisition) and in the API (D2 tree verification): D2 therefore verified the
 * snapshot against the stand-in, not against GitHub itself.
 *
 *   npm run build && TEST_DATABASE_URL=postgres://user@127.0.0.1:5432/postgres npx tsx scripts/local-research-demo.ts \
 *     --clone <dir> --repository owner/name --commit <40-hex> [--out docs/research-runs/local-real-run-1] [--no-screenshots]
 *     [--slither-scan [--tools-root <dir>]] [--apex-shadow --apex-approved-by <name>]
 *
 * C4 options (local-real-run-2):
 *   --slither-scan   the intake requests the EXISTING optional `slither_scan` stage; the worker runs the REAL pinned Slither from the
 *                    verified tools image (--tools-root, default $AGENTSMITH_TOOLS_ROOT; scripts/tools-image.sh build) in the sandbox.
 *   --apex-shadow    the owner-approved LOCAL DEVELOPMENT APEX target only (crytic/not-so-smart-contracts@020dbdb, shadow-target.ts):
 *                    intake never offers APEX, so the run is created through the same createRepositoryResearchRunIn the intake uses,
 *                    with the APEX shadow stage, on the disposable database; the API and the worker get the local-development flag.
 *   --reproduce      STAGE 4 (owner-approved): after the run, DRAFT migrations 0009 and 0010 are applied to THIS disposable database
 *                    only; a recorded human decision appends a template reproduction round to the run (engine/reproduction/steps.ts:
 *                    deterministic template author, then foundry-forge), executed here in direct mode on the verified tools image.
 *                    APEX shadow leads are reproduced as MEASUREMENTS only (never evaluations). Written to reproduction.json.
 *   --weirdness      WEIRDNESS v0 (engine/weirdness, preregistered at 552f4d5): after the run, the DRAFT identity row
 *                    db/drafts/w0-weirdness-identity is applied to THIS disposable database only; the weirdness_questions (generator) and
 *                    weirdness_challenge (evaluator) steps are appended to the run and executed here in direct mode. Written to weirdness.json.
 *   --wait-s <n>     how long to wait for the run (default 600 s).
 *
 * Step 4 options (local-real-run-3):
 *   --approvals      DRAFT migration 0034 (db/drafts/r4-research-approvals) is applied to THIS disposable database only, before the run is
 *                    created: the run then needs (and gets) a recorded human approval. Intake records the operator's submission as the
 *                    approval; the APEX path records an `operator_targeted` approval by --apex-approved-by. Written to approval.json.
 *   --challenge-all  with --reproduce: the reproduction round covers EVERY stored hypothesis whose lead class has a preregistered
 *                    EVIDENCE template (selected from the lead anchors' class only, never claim text), instead of the run-2 targets.
 *                    The APEX measurements of run 2 are taken as before. The integrated investigation records
 *                    (GET /v1/research/snapshots/:id/investigations) are written to investigations.json, and every passing reproduction is
 *                    re-derived with the preregistered derive() from its stored raw results (reproduction.json: rederivation).
 *
 * usx-investigation-1 options:
 *   --dependencies   the run is created with the EXISTING C3 dependency stage (acquire_dependencies); the worker gets
 *                    DEPENDENCY_ACQUISITION_ENABLED=true. Each pinned submodule is served by the same stand-in from a local clone given by
 *                    --dep <owner/repo>@<40-hex>=<dir> (repeatable; several commits of one repository are allowed). A submodule with no
 *                    --dep is answered 404 by the stand-in and recorded by the unchanged resolver as unavailable.
 *   --apex-shadow on the PRODUCTION-approved target (scroll-tech/usx-contracts@9e97256, shadow-target.ts): the run carries the official
 *                    scope (programme, the 20 in-scope paths, the scope-page hash) and goes through the real eligibility path; no
 *                    local-development flag is set.
 */
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Browser, Page } from "playwright-core";
import { gitFixtureFromClone } from "../apps/api/src/acquisition/testing/git-fixture.js";
import { startLoopbackGitHub } from "../apps/api/src/acquisition/testing/loopback-github.js";
import { renderDossierMarkdown, type Dossier } from "../apps/api/src/analysis/solidity/pipeline.js";
import { migratedTestDatabase, REPO_ROOT } from "../apps/api/src/integration/harness.js";
import { launchBrowser } from "./hub-demo.js";
import { createRepositoryResearchRunIn } from "../apps/api/src/acquisition/step.js";
import { APEX_LOCAL_DEV_TARGET_ENV, APEX_SHADOW_LOCAL_DEV_TARGET, APEX_SHADOW_TARGET, localDevApexScope } from "../apps/api/src/apex/shadow-target.js";
import { apexShadowOfRun } from "../apps/api/src/apex/shadow-record.js";
import { dependencyManifestOfRun } from "../apps/api/src/acquisition/dependency-step.js";
import { applyDrafts, DRAFTS } from "../apps/api/src/integration/drafts.js";
import { WorkflowWorker } from "../apps/api/src/worker.js";
import "../apps/api/src/engine/tools/tool-host/register.js";
import { verifiedTools } from "../apps/api/src/engine/tools/tools-image.js";
import { apexProfitMeasurement } from "../apps/api/src/engine/reproduction/derive.js";
import { preregistrationDigest, REGISTRY_SHA256, TEMPLATES } from "../apps/api/src/engine/reproduction/registry.js";
import { runTemplateReproduction } from "../apps/api/src/engine/reproduction/run-template.js";
import { appendTemplateReproduction, leadAnchors, processTemplateReproduceStep, processTemplateValidateStep } from "../apps/api/src/engine/reproduction/steps.js";
import { derive } from "../apps/api/src/engine/reproduction/derive.js";
import { applyApprovalsDraft, applyConditionValidatorsDraft, APPROVALS_DRAFT, CONDITION_VALIDATORS_DRAFT } from "../apps/api/src/integration/drafts.js";
import { recordApprovalIn } from "../apps/api/src/approvals/store.js";
import { parseBountyScope } from "../apps/api/src/acquisition/bounty-scope.js";
import { appendWeirdness, processWeirdnessChallengeStep, processWeirdnessQuestionsStep, WEIRDNESS_CHALLENGE_STEP, WEIRDNESS_QUESTIONS_STEP } from "../apps/api/src/engine/weirdness/steps.js";
import { readFileSync } from "node:fs";

const arg = (name: string, fallback?: string) => { const i = process.argv.indexOf(`--${name}`); const v = i >= 0 ? process.argv[i + 1] : undefined; if (v === undefined && fallback === undefined) { console.error(`--${name} is required`); process.exit(2); } return v ?? fallback!; };
const CLONE = resolve(arg("clone")); const REPOSITORY = arg("repository"); const COMMIT = arg("commit");
const OUT = resolve(arg("out", "docs/research-runs/local-real-run-1")); const SHOTS = join(OUT, "screenshots");
const SCREENSHOTS = !process.argv.includes("--no-screenshots");
const SLITHER = process.argv.includes("--slither-scan");
const TOOLS_ROOT = SLITHER ? resolve(arg("tools-root", process.env.AGENTSMITH_TOOLS_ROOT ?? "")) : "";
if (SLITHER && !process.env.AGENTSMITH_TOOLS_ROOT && !process.argv.includes("--tools-root")) { console.error("--slither-scan needs --tools-root or AGENTSMITH_TOOLS_ROOT (scripts/tools-image.sh path)"); process.exit(2); }
const APEX = process.argv.includes("--apex-shadow");
const APEX_APPROVER = APEX ? arg("apex-approved-by") : "";
// the local-development condition of the approved local APEX target (shadow-target.ts); this process creates the run, so it needs it too
const APEX_PRODUCTION_TARGET = APEX && REPOSITORY.toLowerCase() === APEX_SHADOW_TARGET.repository;
const APEX_ENV: Record<string, string> = APEX && !APEX_PRODUCTION_TARGET ? { [APEX_LOCAL_DEV_TARGET_ENV]: APEX_SHADOW_LOCAL_DEV_TARGET.id } : {};
const DEPENDENCIES = process.argv.includes("--dependencies");
const DEP_ENV: Record<string, string> = DEPENDENCIES ? { DEPENDENCY_ACQUISITION_ENABLED: "true" } : {};
const DEP_CLONES = process.argv.flatMap((a, i) => (a === "--dep" ? [process.argv[i + 1] ?? ""] : [])).map((v) => {
  const m = /^([^/@=\s]+)\/([^/@=\s]+)@([0-9a-f]{40})=(.+)$/.exec(v); if (!m) { console.error(`--dep must be <owner/repo>@<40-hex>=<dir>, got ${v}`); process.exit(2); }
  return { owner: m[1]!, repo: m[2]!, commit: m[3]!, dir: resolve(m[4]!) };
});
/** the official scope of the production-approved target, exactly as recorded (docs/research-runs/usx-scope-evidence.md) */
const usxOfficialScope = () => ({ programme: APEX_SHADOW_TARGET.programme, in_scope_paths: [...APEX_SHADOW_TARGET.inScopePaths], evidence: "https://audits.sherlock.xyz/bug-bounties/273 (recorded: docs/research-runs/usx-scope-evidence.md)", evidence_sha256: APEX_SHADOW_TARGET.evidenceSha256 });
if (APEX || DEPENDENCIES) { process.env.NODE_ENV = "test"; Object.assign(process.env, APEX_ENV); }
const TOOL_ENV: Record<string, string> = SLITHER ? { SLITHER_SCAN_ENABLED: "true", AGENTSMITH_TOOLS_ROOT: TOOLS_ROOT } : {};
const REPRODUCE = process.argv.includes("--reproduce");
const WEIRDNESS = process.argv.includes("--weirdness");
const APPROVALS = process.argv.includes("--approvals");
const CHALLENGE_ALL = process.argv.includes("--challenge-all");
if (CHALLENGE_ALL && !REPRODUCE) { console.error("--challenge-all needs --reproduce"); process.exit(2); }
const WAIT_MS = Number(arg("wait-s", "600")) * 1000;
if (REPRODUCE && !SLITHER) { console.error("--reproduce needs --slither-scan and --tools-root (the verified tools image)"); process.exit(2); }
if (!process.env.TEST_DATABASE_URL) { console.error("TEST_DATABASE_URL is required (a loopback Postgres; the demo creates and drops its own database)"); process.exit(2); }
const [OWNER, NAME] = REPOSITORY.split("/") as [string, string];
mkdirSync(SHOTS, { recursive: true });

const SOURCE_LABEL = `real public repository content (${REPOSITORY}) at commit ${COMMIT}, served by a local GitHub stand-in because the session proxy blocks api.github.com; the D2 GitHub-tree verification therefore verified against the stand-in, not GitHub itself`;
const OPERATOR = randomBytes(36).toString("base64url");
const GH_TOKEN = "github_pat_" + "11LOCALDEMO" + "q".repeat(71); // shape only: the API's GitHub here is the loopback stand-in, which ignores it
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise<number>((res, rej) => { const s = createServer(); s.once("error", rej); s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => res(p)); }); });
const until = async (what: string, f: () => Promise<boolean>, ms: number) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error(`timed out waiting for ${what}`); await sleep(250); } };
type Proc = { code: Promise<number | null>; out: () => string; kill: () => void };
function start(script: string, env: Record<string, string>): Proc {
  const child = spawn(`${REPO_ROOT}node_modules/.bin/tsx`, [`${REPO_ROOT}${script}`], { cwd: REPO_ROOT, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; child.stdout.on("data", (c) => { out += c; }); child.stderr.on("data", (c) => { out += c; });
  return { code: new Promise((r) => child.on("close", (c) => r(c))), out: () => out, kill: () => { child.kill("SIGTERM"); } };
}

/**
 * STAGE 4: the owner-approved targets, selected by the coordinator from the run's lead anchors (class, contract, function), never by
 * claim text: (b) access-control on CEOThrone.Stake, (c) unchecked-call on SecureAuction.withdraw (every hypothesis with that anchor).
 * (a) Overflow.add has no stored hypothesis (APEX shadow only): it is reproduced as a MEASUREMENT against the APEX shadow record.
 */
const TARGETS = [
  { id: "b", cls: "access-control", contract: "CEOThrone", fn: "Stake" },
  { id: "c", cls: "unchecked-call", contract: "SecureAuction", fn: "withdraw" },
];
/**
 * usx-investigation-1: on the production-approved target the coordinator selects, from the run's lead anchors only (class, never claim
 * text), EVERY hypothesis whose class has a preregistered template; every other lead is recorded as "no independent validator for this
 * class/shape". APEX produced no candidate there, so there is no APEX measurement to reproduce.
 */
async function reproduceAllTemplateClasses(runId: string): Promise<void> {
  const owner = db.ownerPool; const t0 = Date.now();
  await applyDrafts(db); // DISPOSABLE database only (this demo creates and drops it); never db/migrations, never production
  const env = { ...process.env, ...TOOL_ENV };
  const anchors = await leadAnchors(owner, runId);
  const classes = new Set(Object.values(TEMPLATES).flatMap((t) => t.classes));
  const all = (await owner.query<{ id: string }>("SELECT id FROM hypotheses WHERE workflow_run_id = $1 ORDER BY id", [runId])).rows.map((r) => r.id);
  const ids = all.filter((h) => anchors.has(h) && classes.has(anchors.get(h)!.cls));
  const notFitting = all.filter((h) => !ids.includes(h)).map((h) => ({ hypothesis_id: h, anchor: anchors.get(h)?.anchor ?? null, class: anchors.get(h)?.cls ?? null, recorded_as: "no independent validator for this class/shape (no preregistered template for the class)" }));
  if (!ids.length) { save("reproduction.json", { label: SOURCE_LABEL, attempted: 0, not_fitting: notFitting, note: "no hypothesis has a class with a preregistered template" }); return; }
  const snap = (await owner.query("SELECT id FROM repo_snapshots WHERE workflow_run_id = $1 AND acquisition_report->'dependency_of' IS NULL", [runId])).rows[0].id as string;
  const decisionId = (await owner.query(`INSERT INTO research_decisions (level, context_run_id, snapshot_id, decided_by_kind, decided_by, mode, rationale)
    VALUES ('function', $1, $2, 'human', 'coordinator (usx-investigation-1, owner-approved)', 'manual', $3) RETURNING id`, [runId, snap,
    `Template reproduction of every hypothesis whose lead class has a preregistered template (${[...classes].join(", ")}), selected from lead anchors only: ${ids.length} of ${all.length}.`])).rows[0].id as string;
  const c = await owner.connect();
  try { await c.query("BEGIN"); await appendTemplateReproduction(c, { decisionId, hypothesisIds: ids }, "coordinator"); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  const worker = new WorkflowWorker(owner, "local-tools-worker", 900, 1); const ctx = { pool: owner, worker, workerId: "local-tools-worker", env };
  const s1 = await worker.claimNext(["specialist_reproduce"], runId); if (!s1) throw new Error("the template author step was not claimable");
  await processTemplateReproduceStep(ctx, s1);
  const s2 = await worker.claimNext(["foundry_validate"], runId); if (!s2) throw new Error("the foundry step was not claimable");
  await processTemplateValidateStep(ctx, s2);
  const out = (k: string) => (owner.query("SELECT output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, k])).then((r) => r.rows[0]?.output);
  const independence = { evaluation_independence: (await owner.query("SELECT * FROM evaluation_independence WHERE hypothesis_id = ANY($1::uuid[]) ORDER BY hypothesis_id, evaluator_id", [ids])).rows };
  const rawDir = join(OUT, "reproduction-raw"); mkdirSync(rawDir, { recursive: true });
  const validated = await out("foundry_validate"); const blobs = new Set<string>();
  for (const r of (validated?.results ?? []) as Array<{ tool?: { raw_output_blobs?: string[] } }>) for (const b of r.tool?.raw_output_blobs ?? []) blobs.add(b);
  for (const t of ((await out("specialist_reproduce"))?.tests ?? []) as Array<{ tests?: Array<{ blob_sha256: string }> }>) for (const f of t.tests ?? []) blobs.add(f.blob_sha256);
  for (const b of blobs) writeFileSync(join(rawDir, b), (await owner.query("SELECT content FROM research_blobs WHERE content_sha256 = $1", [b])).rows[0].content);
  save("reproduction.json", { label: SOURCE_LABEL, disclosure: `draft migrations ${DRAFTS.map((d) => d.file).join(", ")} applied to this DISPOSABLE database only (created and dropped by the demo); the reproduction steps ran in direct mode in this process on the verified tools image`,
    preregistration: { registry_sha256: REGISTRY_SHA256, digest: preregistrationDigest() }, decision_id: decisionId, attempted: ids.map((h) => ({ hypothesis_id: h, ...anchors.get(h)! })), not_fitting: notFitting,
    author_step: await out("specialist_reproduce"), validate_step: validated, independence, wall_ms: Date.now() - t0 });
  console.log(`reproduction: ${ids.length} attempted; ${JSON.stringify(((validated?.results ?? []) as Array<Record<string, unknown>>).map((r) => ({ h: String(r["hypothesis_id"]).slice(0, 8), outcome: r["outcome"], code: r["code"] })))}`);
}

async function reproduce(runId: string): Promise<void> {
  if (APEX_PRODUCTION_TARGET) return reproduceAllTemplateClasses(runId);
  const owner = db.ownerPool; const t0 = Date.now();
  await applyDrafts(db); // DISPOSABLE database only (this demo creates and drops it); never db/migrations, never production
  const env = { ...process.env, ...TOOL_ENV };
  const anchors = await leadAnchors(owner, runId);
  // step 4 (--challenge-all): every hypothesis whose class has a preregistered EVIDENCE template is challenged by template reproduction
  const evidenceClasses = new Set(Object.values(TEMPLATES).filter((t) => t.useAs === "evidence").flatMap((t) => t.classes));
  const chosen = CHALLENGE_ALL
    ? [{ id: "all", cls: [...evidenceClasses].join("|"), contract: "*", fn: "*", hypotheses: [...anchors].filter(([, a]) => evidenceClasses.has(a.cls)).map(([h]) => h).sort() }]
    : TARGETS.map((t) => ({ ...t, hypotheses: [...anchors].filter(([, a]) => a.cls === t.cls && a.anchor.contract === t.contract && a.anchor.function === t.fn).map(([h]) => h) }));
  const ids = chosen.flatMap((c) => c.hypotheses);
  if (!ids.length) throw new Error("no hypothesis matches the stage-4 targets");
  if (ids.length > 50) throw new Error(`${ids.length} hypotheses fit a template; one reproduction round holds at most 50`);
  const snap = (await owner.query("SELECT id FROM repo_snapshots WHERE workflow_run_id = $1", [runId])).rows[0].id as string;
  const decisionId = (await owner.query(`INSERT INTO research_decisions (level, context_run_id, snapshot_id, decided_by_kind, decided_by, mode, rationale)
    VALUES ('function', $1, $2, 'human', $4, 'manual', $3) RETURNING id`, [runId, snap,
    CHALLENGE_ALL ? `Step 4 (owner-requested local-real-run-3): template reproduction challenges EVERY stored hypothesis whose lead class has a preregistered evidence template (${[...evidenceClasses].join(", ")}), selected from lead anchors only: ${ids.length} hypothesis(es). (a) Overflow.add is APEX-shadow only: measurement, not evidence.`
      : `Template reproduction of the owner-approved stage-4 targets: ${chosen.map((c) => `(${c.id}) ${c.cls} ${c.contract}.${c.fn}: ${c.hypotheses.length} hypothesis(es)`).join("; ")}. (a) Overflow.add is APEX-shadow only: measurement, not evidence.`,
    CHALLENGE_ALL ? "coordinator (step 4 local-real-run-3, owner-requested; selection rule: evidence-template class)" : "coordinator (owner-approved stage 4)"])).rows[0].id as string;
  const c = await owner.connect();
  try { await c.query("BEGIN"); await appendTemplateReproduction(c, { decisionId, hypothesisIds: ids }, "coordinator"); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  const worker = new WorkflowWorker(owner, "local-tools-worker", 900, 1); const ctx = { pool: owner, worker, workerId: "local-tools-worker", env };
  const s1 = await worker.claimNext(["specialist_reproduce"], runId); if (!s1) throw new Error("the template author step was not claimable");
  await processTemplateReproduceStep(ctx, s1);
  const s2 = await worker.claimNext(["foundry_validate"], runId); if (!s2) throw new Error("the foundry step was not claimable");
  await processTemplateValidateStep(ctx, s2);
  // APEX shadow leads: MEASUREMENTS only, recorded here, never as evaluations or hypotheses
  const image = verifiedTools(env); if (!image.ok) throw new Error(image.reason);
  const files = (await owner.query<{ path: string; content: Buffer }>(`SELECT f.path, b.content FROM repo_snapshot_files f JOIN research_blobs b ON b.content_sha256 = f.blob_sha256 WHERE f.snapshot_id = $1 AND f.path LIKE '%.sol'`, [snap])).rows;
  const ovf = await runTemplateReproduction({ files, anchor: { file: "integer_overflow/integer_overflow_1.sol", contract: "Overflow", function: "add" }, cls: "integer-overflow", image });
  const out = (k: string) => (owner.query("SELECT output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, k])).then((r) => r.rows[0]?.output);
  const validated = await out("foundry_validate");
  const kothIds = [...anchors].filter(([, a]) => a.cls === "access-control" && a.anchor.contract === "CEOThrone" && a.anchor.function === "Stake").map(([h]) => h);
  const koth = (validated.results as Array<{ hypothesis_id: string; observations?: Record<string, boolean | null> }>).find((r) => kothIds.includes(r.hypothesis_id));
  // step 4: every passing record re-derived with the PREREGISTERED derive() from its stored raw per-test results (read-only use)
  const tests = new Map(((await out("specialist_reproduce")).tests as Array<Record<string, unknown>>).map((t) => [String(t["hypothesis_id"]), t]));
  const rederivation = (validated.results as Array<Record<string, any>>).filter((r) => r["tool"] && r["template"]).map((r) => {
    const d = derive(TEMPLATES[String(r["template"])]!, r["tool"]["results"][0], r["tool"]["results"][1], (tests.get(String(r["hypothesis_id"]))?.["observations"] ?? []) as string[], { toolsVerified: r["tool"]["verified"] === true });
    const outcome = d.outcome === "measurement" ? "inconclusive" : d.outcome;
    return { hypothesis_id: r["hypothesis_id"], stored: { outcome: r["outcome"], code: r["code"] }, rederived: { outcome, code: d.code, effect_tier: d.effectTier }, equal: outcome === r["outcome"] && d.code === r["code"] };
  });
  const independence = { evaluation_independence: (await owner.query("SELECT * FROM evaluation_independence WHERE hypothesis_id = ANY($1::uuid[]) ORDER BY hypothesis_id, evaluator_id", [ids])).rows,
    hypothesis_independence: (await owner.query("SELECT * FROM hypothesis_independence WHERE hypothesis_id = ANY($1::uuid[]) ORDER BY hypothesis_id", [ids])).rows };
  // raw forge stdout of every evaluation run, and every generated harness, out of the disposable database before it is dropped
  const rawDir = join(OUT, "reproduction-raw"); mkdirSync(rawDir, { recursive: true });
  const blobs = new Set<string>();
  for (const r of validated.results as Array<{ tool?: { raw_output_blobs?: string[] } }>) for (const b of r.tool?.raw_output_blobs ?? []) blobs.add(b);
  for (const t of (await out("specialist_reproduce")).tests as Array<{ tests?: Array<{ blob_sha256: string }> }>) for (const f of t.tests ?? []) blobs.add(f.blob_sha256);
  for (const b of blobs) writeFileSync(join(rawDir, b), (await owner.query("SELECT content FROM research_blobs WHERE content_sha256 = $1", [b])).rows[0].content);
  ovf.rawOutputs.forEach((o, i) => writeFileSync(join(rawDir, `apex-a-overflow-run${i + 1}.json`), o));
  if (ovf.test) writeFileSync(join(rawDir, "apex-a-overflow-Repro.t.sol"), ovf.test.content);
  const runAfter = (await owner.query("SELECT status, completed_at FROM workflow_runs WHERE id = $1", [runId])).rows[0];
  const memory = { run_after_reproduction: runAfter, research_decisions: (await owner.query("SELECT * FROM research_decisions WHERE id = $1", [decisionId])).rows, research_effort: (await owner.query("SELECT * FROM research_effort WHERE workflow_run_id = $1", [runId])).rows };
  save("reproduction.json", { label: SOURCE_LABEL, disclosure: `draft migrations ${DRAFTS.map((d) => d.file).join(", ")} applied to this DISPOSABLE database only (created and dropped by the demo); the reproduction steps ran in direct mode in this process on the verified tools image`,
    preregistration: { commit: "a2a3552", registry_sha256: REGISTRY_SHA256, digest: preregistrationDigest() }, decision_id: decisionId, targets: chosen,
    author_step: await out("specialist_reproduce"), validate_step: validated, independence, memory, rederivation,
    apex_measurements: { label: "APEX shadow leads reproduced as MEASUREMENTS ONLY: never a hypothesis, never an evaluation, never counted",
      a_overflow_add: { template: ovf.author.template, derived: ovf.derived, abstention: ovf.abstention ?? null, compile: ovf.compile, forge: ovf.forge, test_sha256: ovf.author.test_sha256, raw_outputs: ovf.rawOutputs },
      b_ceothrone_withdraw: koth?.observations ? { from: "the T-AC-ROLE@1 runs of target (b) (same harness, same two runs)", measurement: apexProfitMeasurement(koth.observations), observations: koth.observations } : { not_measured: "target (b) produced no observations" },
      reentranceexploit_deposit: { not_attempted: "no preregistered template fits (the anchor takes an address and the recipient is chosen by the paying caller); recorded as not attempted" } },
    wall_ms: Date.now() - t0 });
  console.log(`reproduction: ${JSON.stringify((validated.results as Array<Record<string, unknown>>).map((r) => ({ h: String(r["hypothesis_id"]).slice(0, 8), outcome: r["outcome"], code: r["code"] })))}; APEX (a): ${JSON.stringify(ovf.derived ?? ovf.abstention)}`);
}

/** WEIRDNESS v0: the two appended steps, in direct mode, on this disposable database (the identity row is a DRAFT, applied here only). */
async function weirdness(runId: string): Promise<void> {
  const owner = db.ownerPool; const t0 = Date.now();
  const draft = "db/drafts/w0-weirdness-identity/w0_weirdness_identity.sql";
  await owner.query(readFileSync(join(REPO_ROOT, draft), "utf8")); // DISPOSABLE database only; never db/migrations, never production
  const c = await owner.connect();
  try { await c.query("BEGIN"); await appendWeirdness(c, runId, "coordinator (weirdness v0, local development)"); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  const worker = new WorkflowWorker(owner, "local-weirdness-worker", 1800, 1); const ctx = { pool: owner, worker, workerId: "local-weirdness-worker", env: { ...process.env, ...TOOL_ENV } };
  const s1 = await worker.claimNext([WEIRDNESS_QUESTIONS_STEP], runId); if (!s1) throw new Error("the weirdness_questions step was not claimable");
  await processWeirdnessQuestionsStep(ctx, s1);
  const s2 = await worker.claimNext([WEIRDNESS_CHALLENGE_STEP], runId); if (!s2) throw new Error("the weirdness_challenge step was not claimable");
  await processWeirdnessChallengeStep(ctx, s2);
  const out = async (k: string) => (await owner.query("SELECT output, status FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, k])).rows[0];
  const q = await out(WEIRDNESS_QUESTIONS_STEP); const ch = await out(WEIRDNESS_CHALLENGE_STEP);
  const ids = ((q.output.questions ?? []) as Array<{ hypothesis_id: string }>).map((x) => x.hypothesis_id);
  const independence = (await owner.query("SELECT * FROM evaluation_independence WHERE hypothesis_id = ANY($1::uuid[]) ORDER BY hypothesis_id, evaluator_id", [ids])).rows;
  const runAfter = (await owner.query("SELECT status, completed_at FROM workflow_runs WHERE id = $1", [runId])).rows[0];
  save("weirdness.json", { label: SOURCE_LABEL, disclosure: `draft ${draft} applied to this DISPOSABLE database only (created and dropped by the demo); the Weirdness steps ran in direct mode in this process`,
    questions_step: q, challenge_step: ch, evaluation_independence: independence, run_after: runAfter, wall_ms: Date.now() - t0 });
  console.log(`weirdness: ${ids.length} questions; ${((ch.output.foundry ?? []) as Array<{ attempted: boolean }>).filter((f) => f.attempted).length} Foundry attempts; ${Date.now() - t0} ms`);
}

const fx = gitFixtureFromClone(CLONE, COMMIT, { owner: OWNER, repo: NAME });
const db = await migratedTestDatabase();
if (APPROVALS) await applyApprovalsDraft(db); // DISPOSABLE database only (created and dropped here); never db/migrations, never production
// the condition validators' identity rows (draft), so the database's independence views know their family; DISPOSABLE database only
await applyConditionValidatorsDraft(db);
const CONDITION_DRAFT_DISCLOSURE = `draft ${CONDITION_VALIDATORS_DRAFT.dir}/${CONDITION_VALIDATORS_DRAFT.file} (six analysis_identities rows for the condition validators) applied to this DISPOSABLE database only (created and dropped by the demo)`;
const gh = await startLoopbackGitHub();
gh.add(fx);
const depFixtures = DEP_CLONES.map((d) => { const f = gitFixtureFromClone(d.dir, d.commit, { owner: d.owner, repo: d.repo }); gh.add(f); return f; });
const dir = mkdtempSync(join(tmpdir(), "local-research-demo-"));
const procs: Proc[] = [];
let browser: Browser | null = null;
const secrets: string[] = [OPERATOR, GH_TOKEN];
const save = (name: string, body: unknown) => {
  const json = typeof body === "string" ? body : JSON.stringify(body, null, 1) + "\n";
  if (secrets.some((s) => json.includes(s))) throw new Error(`a secret appeared in ${name}`);
  writeFileSync(join(OUT, name), json);
};
let failure: unknown = null;
try {
  console.log(`source: ${SOURCE_LABEL}`);
  console.log(CONDITION_DRAFT_DISCLOSURE);
  console.log(`stand-in serves ${fx.treeEntries.filter((e) => e.type === "blob").length} blobs, tree ${fx.treeSha}, archive ${fx.tarGz.length} bytes`);
  for (const f of depFixtures) console.log(`  dependency clone ${f.owner}/${f.repo}@${f.commitSha}: ${f.treeEntries.filter((e) => e.type === "blob").length} blobs, archive ${f.tarGz.length} bytes`);
  // 1. the real API process: worker routes on the private listener; its own GitHubSource (D2) points at the stand-in
  const ports = { pub: await freePort(), priv: await freePort() };
  const api = start("apps/api/src/server.ts", { NODE_ENV: "test", DATABASE_URL: db.url, API_BEARER_TOKEN: OPERATOR, HOST: "127.0.0.1", PORT: String(ports.pub), LOG_LEVEL: "warn", HUB_DATA_KIND: "test",
    WORKER_API_ENABLED: "true", WORKER_API_HOST: "127.0.0.1", WORKER_API_PORT: String(ports.priv), WORKER_API_GITHUB_TEST_ORIGIN: gh.origin, GITHUB_TOKEN: GH_TOKEN,
    STRUCTURAL_ANALYSIS_ENABLED: "true", HUB_ASSETS_DIR: join(REPO_ROOT, "dist", "web"), ...TOOL_ENV, ...APEX_ENV, ...DEP_ENV });
  procs.push(api);
  const base = `http://127.0.0.1:${ports.pub}`;
  await until("API health", async () => { try { return (await fetch(`${base}/health/live`)).ok; } catch { return false; } }, 60_000);
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${OPERATOR}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await res.text();
    return { status: res.status, body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text };
  };

  // 2. intake over HTTP: the repository URL pinned to the commit
  const submitted = `https://github.com/${REPOSITORY}/tree/${COMMIT}`;
  let intake: { status: number; body: any };
  if (!APEX && !DEPENDENCIES) {
    intake = await call("POST", "/v1/intake", { kind: "url", value: submitted, source: "github", notes: "Owner-approved local capability check on a public teaching repository (not a discovery).", ...(SLITHER ? { analysis: { slither_scan: true } } : {}) });
    if (intake.status !== 202 || intake.body.workflow_type !== "repository_research") throw new Error(`intake did not queue a repository_research run: ${intake.status} ${JSON.stringify(intake.body)}`);
  } else {
    // intake never offers APEX: the same insert the intake uses, with the owner-approved local target's shadow stage and its defined scope
    const c = await db.ownerPool.connect();
    try {
      await c.query("BEGIN");
      const scope = APEX_PRODUCTION_TARGET || (!APEX && REPOSITORY.toLowerCase() === APEX_SHADOW_TARGET.repository) ? usxOfficialScope() : APEX ? localDevApexScope() : undefined;
      const notes = APEX_PRODUCTION_TARGET ? "usx-investigation-1: owner-approved passive investigation of the official Sherlock 273 scope; nothing is submitted." : "Owner-approved local capability check (APEX local-development target crytic@020dbdb); not a discovery.";
      // step 4 (--approvals): this path is an operator's targeted command, recorded as the human approval of exactly this commit and these stages
      const approval = APPROVALS ? await recordApprovalIn(c, { kind: "operator_targeted", decidedBy: APEX_APPROVER || "owner", repository: REPOSITORY, ref: COMMIT,
        stages: { structural_analysis: true, slither_scan: SLITHER, dependencies: DEPENDENCIES, apex_shadow: APEX }, scope: scope ? { bounty_scope: parseBountyScope(scope) } : {}, note: notes }) : null;
      const { runId: id } = await createRepositoryResearchRunIn(c, { repository: REPOSITORY, ref: COMMIT }, "user", { structuralAnalysis: true, slitherScan: SLITHER, dependencies: DEPENDENCIES,
        ...(scope ? { bountyScope: scope } : {}), ...(APEX ? { apexShadow: { approvedBy: APEX_APPROVER } } : {}),
        intake: { submitted_url: submitted, source: "github", notes }, ...(approval ? { approval } : {}) });
      await c.query("COMMIT");
      intake = { status: 202, body: { id, workflow_type: "repository_research", created_via: "createRepositoryResearchRunIn (the intake's own insert; intake offers neither APEX nor the dependency stage)", slither_scan: SLITHER, dependencies: DEPENDENCIES,
        bounty_scope: scope ?? null, apex_shadow: APEX ? { approved_by: APEX_APPROVER, target: APEX_PRODUCTION_TARGET ? `${APEX_SHADOW_TARGET.repository}@${APEX_SHADOW_TARGET.commit} (production-approved; real eligibility path)` : APEX_SHADOW_LOCAL_DEV_TARGET.id } : null } };
    } catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
  }
  const runId = intake.body.id as string;
  console.log(`intake -> run ${runId}: ${JSON.stringify(intake.body.steps)}`);

  // 3. a run-scoped worker token minted through the API; the remote worker reads it from a file it unlinks
  const minted = await call("POST", `/v1/research/runs/${runId}/worker-tokens`, { ttl_seconds: 3600, created_by: "operator@local-demo" });
  if (minted.status !== 201 && minted.status !== 200) throw new Error(`token mint refused: ${minted.status} ${JSON.stringify(minted.body)}`);
  secrets.push(minted.body.token);
  const tokenFile = join(dir, `token-${randomUUID()}`); writeFileSync(tokenFile, `${minted.body.token}\n`, { mode: 0o600 });
  const t0 = Date.now();
  const worker = start("scripts/local-research-worker.ts", { NODE_ENV: "test", WORKER_STORE: "api", WORKER_API_URL: `http://127.0.0.1:${ports.priv}`, WORKER_API_TOKEN_FILE: tokenFile, WORKER_ALLOW_UNSIGNED_APPROVALS: "true",
    STRUCTURAL_ANALYSIS_ENABLED: "true", LOCAL_GITHUB_STANDIN_ORIGIN: gh.origin, ...TOOL_ENV, ...APEX_ENV, ...DEP_ENV });
  procs.push(worker);

  // 4. wait for the run to finish
  const owner = db.ownerPool;
  await until("the run to finish", async () => ["succeeded", "failed", "cancelled"].includes((await owner.query("SELECT status FROM workflow_runs WHERE id = $1", [runId])).rows[0].status), WAIT_MS);
  const workerCode = await Promise.race([worker.code, sleep(30_000).then(() => "still running")]);
  const runRow = (await owner.query("SELECT status, created_at, completed_at FROM workflow_runs WHERE id = $1", [runId])).rows[0];
  const steps = (await owner.query(`SELECT step_key, sequence, status, attempt, started_at, completed_at, output, error FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence`, [runId])).rows;
  const timings = steps.map((s) => ({ step: s.step_key, status: s.status, attempt: s.attempt, seconds: s.started_at && s.completed_at ? Math.round((s.completed_at - s.started_at) / 100) / 10 : null, error: s.error ?? null }));
  console.log(`run ${runRow.status} in ${Math.round((Date.now() - t0) / 1000)} s; worker exit ${workerCode}`);
  for (const t of timings) console.log(`  ${t.step.padEnd(20)} ${t.status.padEnd(10)} ${t.seconds ?? "-"} s${t.error ? ` ${JSON.stringify(t.error).slice(0, 300)}` : ""}`);
  save("worker.log", worker.out()); save("api.log", api.out());
  if (runRow.status !== "succeeded") throw new Error(`the run ended ${runRow.status}`);
  if (REPRODUCE) await reproduce(runId);
  if (WEIRDNESS) await weirdness(runId);

  // 5. read everything back through the real HTTP API
  const acq = steps.find((s) => s.step_key === "acquire_repository")!.output as { snapshot_id: string };
  const snapshotId = acq.snapshot_id;
  const projects = await call("GET", "/v1/research/projects");
  const projectId = (projects.body.items as Array<{ id: string }>)[0]!.id;
  const hypotheses: unknown[] = []; for (let offset = 0; ; offset += 100) { const p = await call("GET", `/v1/research/hypotheses?limit=100&offset=${offset}`); hypotheses.push(...p.body.items); if (p.body.items.length < 100) break; }
  const evidence: unknown[] = []; for (let offset = 0; ; offset += 100) { const p = await call("GET", `/v1/research/evidence?limit=100&offset=${offset}`); evidence.push(...p.body.items); if (p.body.items.length < 100) break; }
  const hypothesisDetail = await Promise.all((hypotheses as Array<{ id: string }>).map(async (h) => (await call("GET", `/v1/research/hypotheses/${h.id}`)).body));
  const dossier = await call("GET", `/v1/research/snapshots/${snapshotId}/dossier`);
  if (dossier.status !== 200) throw new Error(`dossier not served: ${dossier.status} ${JSON.stringify(dossier.body)}`);
  const records = {
    label: SOURCE_LABEL, condition_validator_identity_draft: CONDITION_DRAFT_DISCLOSURE, run_id: runId, snapshot_id: snapshotId, project_id: projectId, intake_request: { kind: "url", value: submitted, source: "github" }, intake_response: intake.body,
    worker: { mode: "remote (option D: WORKER_STORE=api, run-scoped token, no database credential)", exit: workerCode, token_id: minted.body.token_id },
    run: { status: runRow.status, created_at: runRow.created_at, completed_at: runRow.completed_at }, step_timings: timings, step_outputs: Object.fromEntries(steps.map((s) => [s.step_key, s.output])),
    stand_in_requests: gh.hits.map((h) => `${h.method} ${h.url.replace(/\?.*$/, "")}`),
    overview: (await call("GET", "/v1/research/overview")).body, projects: projects.body, project: (await call("GET", `/v1/research/projects/${projectId}`)).body,
    snapshot: (await call("GET", `/v1/research/snapshots/${snapshotId}`)).body, files: (await call("GET", `/v1/research/snapshots/${snapshotId}/files?limit=200`)).body,
    surface: (await call("GET", `/v1/research/snapshots/${snapshotId}/surface`)).body,
    progress: (await call("GET", `/v1/research/runs/${runId}/progress`)).body, coordination: (await call("GET", `/v1/research/runs/${runId}/coordination`)).body,
    activity: (await call("GET", "/v1/research/activity?limit=200")).body, timeline: (await call("GET", `/v1/research/timeline?run=${runId}&limit=200`)).body,
    engine_status: (await call("GET", "/v1/engine/status")).body, engine_components: (await call("GET", "/v1/engine/components")).body,
  };
  save("records.json", records);
  if (APEX) save("apex-shadow.json", await apexShadowOfRun(owner, runId));
  if (DEPENDENCIES) save("dependencies.json", { label: SOURCE_LABEL, dep_clones: depFixtures.map((f) => ({ repository: `${f.owner}/${f.repo}`, commit: f.commitSha, tree: f.treeSha, blobs: f.treeEntries.filter((e) => e.type === "blob").length })),
    manifest: await dependencyManifestOfRun(owner, runId), snapshots: (await owner.query("SELECT id, repository, commit_sha, file_count, total_bytes, manifest_sha256, sealed_at IS NOT NULL AS sealed, acquisition_report->'dependency_of'->>'path' AS dependency_path FROM repo_snapshots WHERE workflow_run_id = $1 ORDER BY created_at", [runId])).rows });
  save("hypotheses.json", { label: SOURCE_LABEL, items: hypothesisDetail });
  save("evidence.json", { label: SOURCE_LABEL, items: evidence });
  save("dossier.json", dossier.body);
  if (CHALLENGE_ALL) save("investigations.json", { label: SOURCE_LABEL, ...(await call("GET", `/v1/research/snapshots/${snapshotId}/investigations`)).body });
  if (APPROVALS) save("approval.json", { label: SOURCE_LABEL, disclosure: `draft migration ${APPROVALS_DRAFT.file} applied to this DISPOSABLE database only (created and dropped by the demo)`,
    run_approval: (await call("GET", `/v1/research/runs/${runId}/approval`)).body, approvals: (await call("GET", "/v1/research/approvals")).body,
    unapproved_run_refused: await (async () => { const c = await db.ownerPool.connect(); try { await c.query("BEGIN"); await createRepositoryResearchRunIn(c, { repository: REPOSITORY, ref: COMMIT }, "user", { structuralAnalysis: true }); await c.query("COMMIT"); return "NOT REFUSED"; } catch (e) { await c.query("ROLLBACK").catch(() => undefined); return (e as Error).message; } finally { c.release(); } })() });
  save("dossier.md", `> **Read first.** This dossier is of ${SOURCE_LABEL}. Where the text below says "API-VERIFIED against GitHub", the API's GitHub client was pointed at that local stand-in.\n\n` + renderDossierMarkdown(dossier.body as Dossier));
  console.log(`saved records.json, hypotheses.json (${hypotheses.length}), evidence.json (${evidence.length}), dossier.json, dossier.md in ${OUT}`);

  // 6. the hub, the token typed into its unlock screen
  if (SCREENSHOTS) {
    browser = await launchBrowser();
    const firstHypothesis = (hypotheses as Array<{ id: string }>)[0]?.id;
    const firstSol = (records.files.items as Array<{ path: string }> | undefined)?.find((f) => f.path.endsWith(".sol"))?.path ?? "";
    const views: Array<[string, string, string]> = [
      ["01-research-home", "#/home", ".view"], ["02-control-room", "#/control", ".view"], ["03-projects", "#/projects", ".view"], ["04-project", `#/projects/${projectId}`, ".view"],
      ["05-repository", `#/repository/${snapshotId}?path=${encodeURIComponent(firstSol)}`, ".view"], ["06-hypotheses", "#/hypotheses", ".view"],
      ...(firstHypothesis ? [["07-hypothesis", `#/hypotheses/${firstHypothesis}`, ".view"] as [string, string, string]] : []),
      ["08-evidence", "#/evidence", ".view"], ["09-activity", "#/activity", ".view"], ["10-operations", `#/operations?run=${runId}`, ".ops-grid"],
      ...(CHALLENGE_ALL ? [["14-investigations", `#/investigations?snapshot=${snapshotId}`, ".view"], ["15-investigations-reproduced", `#/investigations?snapshot=${snapshotId}&tier=reproduced`, ".view"],
        ["16-investigations-weakened", `#/investigations?snapshot=${snapshotId}&tier=weakened`, ".view"]] as Array<[string, string, string]> : []),
      ...(APPROVALS ? [["17-bounties-proposals", "#/bounties/proposals", ".view"]] as Array<[string, string, string]> : []),
    ];
    const unlock = async (p: Page) => {
      await p.goto(`${base}/hub/#/home`);
      await p.fill("#token", OPERATOR); await p.press("#token", "Enter");
      await p.waitForSelector(".view", { timeout: 30_000 });
    };
    const open = async (p: Page, hash: string, ready: string) => {
      await p.goto(`${base}/hub/${hash}`); await p.reload();
      await p.waitForSelector(ready, { timeout: 60_000 });
      await p.waitForFunction(() => !document.querySelector(".state-loading"), undefined, { timeout: 60_000 });
      await p.evaluate(() => { document.querySelectorAll<HTMLElement>(".matrix-rain").forEach((c) => c.style.setProperty("display", "none")); window.scrollTo(0, 0); });
    };
    const shot = async (p: Page, name: string, maxHeight: number) => {
      const path = join(SHOTS, `${name}.png`);
      const height = await p.evaluate(() => document.documentElement.scrollHeight);
      const width = p.viewportSize()!.width;
      await p.screenshot({ path, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, maxHeight) } });
      console.log(`${name}.png ${Math.round(statSync(path).size / 1024)} KiB`);
    };
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await desktop.newPage(); page.on("pageerror", (e) => console.error(`page error: ${e.message}`));
    await unlock(page);
    for (const [name, hash, ready] of views) { await open(page, hash, ready); await shot(page, name, 1500); }
    // the coordination panels of the Operations view, each opened
    await open(page, `#/operations?run=${runId}`, ".coord-grid .coord-states-panel");
    await page.evaluate(`(() => { for (const d of document.querySelectorAll(".coord-grid details")) d.open = true; document.querySelector(".coord-grid").scrollIntoView({ block: "start" }); })()`);
    const el = (await page.$(".coord-grid"))!; const box = (await el.boundingBox())!;
    const top = await page.evaluate(() => document.querySelector(".coord-grid")!.getBoundingClientRect().top + window.scrollY);
    await page.screenshot({ path: join(SHOTS, "11-operations-coordination.png"), fullPage: true, clip: { x: Math.max(0, box.x - 4), y: Math.max(0, top - 4), width: box.width + 8, height: Math.min(box.height + 8, 2000) } });
    console.log(`11-operations-coordination.png ${Math.round(statSync(join(SHOTS, "11-operations-coordination.png")).size / 1024)} KiB`);
    await desktop.close();
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const pp = await phone.newPage(); await unlock(pp);
    await open(pp, `#/operations?run=${runId}`, ".ops-grid"); await shot(pp, "12-phone-390-operations", 1600);
    await open(pp, "#/hypotheses", ".view"); await shot(pp, "13-phone-390-hypotheses", 1400);
    await phone.close();
  }
} catch (error) { failure = error; console.error(error); }
finally {
  for (const p of procs) p.kill();
  await sleep(500);
  await browser?.close(); await gh.close(); rmSync(dir, { recursive: true, force: true }); await db.drop();
}
process.exitCode = failure ? 1 : 0;
