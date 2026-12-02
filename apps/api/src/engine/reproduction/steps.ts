import type { Pool, PoolClient } from "pg";
import { sealedSnapshot, withHeartbeat } from "../../analysis/solidity/step.js";
import { ResearchStore, sha256Hex } from "../../research-state.js";
import type { ClaimedStep, WorkflowWorker } from "../../worker.js";
import { FOUNDRY_VERSION } from "../capabilities.js";
import { appendReproductionIn, reproduceInputSchema } from "../reproduction.js";
import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { toolSource } from "../tools/tools-image.js";
import { derive, type Derived } from "./derive.js";
import { oracleVersionTag, preregistrationDigest, REGISTRY_SHA256, TEMPLATE_AUTHOR, TEMPLATES } from "./registry.js";
import { compileTarget, type CompileContext } from "./run-template.js";
import { dependencyManifestOfRun, dependencySolidityFilesOfRun } from "../../acquisition/dependency-step.js";
import { usableRemappings } from "../../acquisition/dependencies.js";
import { authorTest, type TemplateAuthorInput } from "./template-author.js";
import { compileProfileOfSnapshot } from "../../research-compile-context.js";
import { forgeCompileForSnapshot, type ForgeCompile } from "./forge-compile.js";

/**
 * Template reproduction IN THE LOOP (C4 stage 4): the existing continuation of the claims' own run (reproduction.ts:
 * `specialist_reproduce` then `foundry_validate`, one round per run), with the DETERMINISTIC template author instead of an attended one.
 *
 *   specialist_reproduce  author `template-reproducer@1+oracle-<registry>`: per claim, the anchor (file, contract, function name) and
 *                         class from the run's recorded lead keys, NOTHING else of the claim; compiles the anchor's file with the pinned
 *                         solc (sandbox); writes the harness; stores it as a blob. Abstains per claim with a reason.
 *   foundry_validate      evaluator `foundry-forge@1.5.1+oracle-<registry>` (family evm-execution, 0016): runs each harness TWICE with
 *                         the verified forge and forge-std, derives the preregistered outcome, writes ONE evaluation per claim
 *                         (supports / weakens / inconclusive), with every raw output stored as a blob.
 *
 * Local tool runs only: this module is excluded from the production build. It never records `contradicts` and the API never receives a
 * worker verdict here (direct mode, on a disposable database with drafts 0009/0010).
 */
export const AUTHOR_VERSION = () => `${TEMPLATE_AUTHOR.version}+${oracleVersionTag()}`;
export const EVALUATOR_VERSION = () => `${FOUNDRY_VERSION}+${oracleVersionTag()}`;
type Ctx = { pool: Pool; worker: WorkflowWorker; workerId: string; env?: Record<string, string | undefined> };

/** ONLY what the author may read from a recorded lead key: the anchor's file, contract, function NAME and class. Lines, mechanism, facts: dropped. */
export function authorAnchor(entry: { facts?: { file?: unknown }; anchor?: { class?: unknown; contract?: unknown; function?: unknown } }): { anchor: TemplateAuthorInput["anchor"]; cls: string } | null {
  const file = entry.facts?.file; const a = entry.anchor;
  if (typeof file !== "string" || !a || typeof a.class !== "string" || typeof a.contract !== "string" || typeof a.function !== "string") return null;
  return { anchor: { file, contract: a.contract, function: a.function.replace(/\(.*$/, "") }, cls: a.class };
}

/** the run's lead keys by hypothesis (structural analysis and Slither record them the same way) */
export async function leadAnchors(db: Pick<Pool, "query">, runId: string): Promise<Map<string, { anchor: TemplateAuthorInput["anchor"]; cls: string }>> {
  const rows = (await db.query<{ output: { lead_keys?: Array<{ hypothesis_id: string } & Parameters<typeof authorAnchor>[0]> } }>(
    "SELECT output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key IN ('analyze_structure', 'slither_scan') AND status = 'succeeded'", [runId])).rows;
  const m = new Map<string, { anchor: TemplateAuthorInput["anchor"]; cls: string }>();
  for (const r of rows) for (const e of r.output?.lead_keys ?? []) { const a = authorAnchor(e); if (a) m.set(e.hypothesis_id, a); }
  return m;
}

/** appends the round to the claims' run (one per run), decided by a recorded decision (0010) */
export async function appendTemplateReproduction(client: Pick<PoolClient, "query">, a: { decisionId: string; hypothesisIds: string[] }, createdBy: string) {
  return appendReproductionIn(client, { decisionId: a.decisionId, hypothesisIds: a.hypothesisIds, author: { id: TEMPLATE_AUTHOR.id, version: AUTHOR_VERSION() }, evaluator: { id: "foundry-forge", version: EVALUATOR_VERSION() } }, createdBy);
}

/** The run's compile context (C3), or undefined for a run without a dependency manifest. The manifest's digest is re-checked when read. */
export async function compileContextOfRun(db: Pick<Pool, "query">, runId: string): Promise<CompileContext | undefined> {
  const d = await dependencyManifestOfRun(db, runId);
  if (!d.manifest) return undefined;
  const ctx: CompileContext = { dependencyFiles: await dependencySolidityFilesOfRun(db, runId), remappings: usableRemappings(d.manifest) };
  // M3-E: when the run's sealed snapshot has a recorded compile profile, compileTarget compiles with the DEPLOYED build profile (recorded
  // solc + via-IR/optimizer/evm), not the pragma. Guarded on the memory-core draft table existing and a profile being recorded; otherwise
  // the documented temporary pragma path (historical runs / profile system not installed). Removal condition in the drafts README.
  const hasProfiles = (await db.query<{ t: string | null }>("SELECT to_regclass('research_snapshot_compile_profiles') AS t")).rows[0]?.t != null;
  if (hasProfiles) {
    const snap = (await db.query<{ id: string }>("SELECT id FROM repo_snapshots WHERE workflow_run_id = $1 AND sealed_at IS NOT NULL ORDER BY sealed_at DESC LIMIT 1", [runId])).rows[0];
    const linked = snap ? await compileProfileOfSnapshot(db, snap.id) : null;
    if (linked) return { ...ctx, profile: linked.profile };
  }
  return ctx;
}

const solFiles = async (db: Pick<Pool, "query">, snapshotId: string) => (await db.query<{ path: string; content: Buffer }>(
  `SELECT f.path, b.content FROM repo_snapshot_files f JOIN research_blobs b ON b.content_sha256 = f.blob_sha256 WHERE f.snapshot_id = $1 AND f.path LIKE '%.sol' ORDER BY f.path COLLATE "C"`, [snapshotId])).rows;

export async function processTemplateReproduceStep(ctx: Ctx, step: ClaimedStep): Promise<void> {
  const a = reproduceInputSchema.parse(step.input); const env = ctx.env ?? process.env;
  if (a.author.id !== TEMPLATE_AUTHOR.id) throw new Error("not a template reproduction round");
  const lease = { stepId: step.id, workerId: ctx.workerId }; const store = new ResearchStore(ctx.pool);
  const snap = await sealedSnapshot(ctx.pool, store, step.workflow_run_id); const started = Date.now();
  await withHeartbeat(ctx, step, async () => {
    const source = toolSource(env); const anchors = await leadAnchors(ctx.pool, step.workflow_run_id); const files = await solFiles(ctx.pool, snap.snapshotId);
    const context = await compileContextOfRun(ctx.pool, step.workflow_run_id);
    const tests: Array<Record<string, unknown>> = [];
    for (const c of a.claims) {
      const an = anchors.get(c.hypothesisId);
      const none = (code: string, reason: string, extra: Record<string, unknown> = {}) => tests.push({ claim: c.claim, hypothesis_id: c.hypothesisId, none: true, code, reason: reason.slice(0, 1000), ...extra });
      if (source.mode !== "image") { none("tool_unverified", source.mode === "refused" ? source.reason : "no verified tools image (AGENTSMITH_TOOLS_ROOT): templates are compiled only with the pinned, verified solc"); continue; }
      if (!an) { none("no_anchor", "the run recorded no lead key for this hypothesis"); continue; }
      const comp = await compileTarget({ files, path: an.anchor.file, contract: an.anchor.contract, image: source.image, ...(context ? { context } : {}) });
      if (!comp.ok) { none("old_solidity_not_compiled", comp.failure.detail, { failed_attempts: comp.failedAttempts }); continue; }
      const t = authorTest({ anchor: an.anchor, cls: an.cls, artefact: { abi: comp.abi, bytecode: comp.bytecode, compiler: `solc ${comp.solc}` } });
      if (!t.ok) { none(t.code, t.reason, { anchor: an.anchor, class: an.cls }); continue; }
      const f = t.files[0]!; const blob = (await store.putBlob(lease, Buffer.from(f.content, "utf8"))).sha256;
      tests.push({ claim: c.claim, hypothesis_id: c.hypothesisId, tests: [{ path: f.path, blob_sha256: blob }], match_test: t.matchTest, intent: "demonstrate", template: t.template.id, observations: t.observations,
        demonstrates: `preregistered ${t.template.id} (${t.template.primary}); outcome by the preregistered derivation, never by this text`,
        anchor: an.anchor, class: an.cls, facts_used: t.facts_used,
        target_compile: { solc: comp.solc, solc_sha256: comp.solcSha256, source_sha256: comp.sourceSha256, bytecode_sha256: sha256Hex(Buffer.from(comp.bytecode, "hex")), stdout_sha256: comp.stdoutSha256, args: comp.args, exit_code: comp.exitCode, failed_attempts: comp.failedAttempts } });
    }
    await ctx.worker.complete(step.id, { status: "tests_recorded", author: { id: TEMPLATE_AUTHOR.id, version: AUTHOR_VERSION(), analysis_family: TEMPLATE_AUTHOR.analysisFamily, method: TEMPLATE_AUTHOR.method, runtime: "in_process (deterministic)",
      registry_sha256: REGISTRY_SHA256, preregistration_digest: preregistrationDigest(), reads: "anchor (file, contract, function name), class, and the compiler's ABI and bytecode; never claim, rationale, spans, lines, evaluations, reviews or detector text" },
      tests, snapshot_id: snap.snapshotId, manifest_sha256: snap.manifestSha256, wall_ms: Date.now() - started });
  });
}

const EFFECT_WORDING: Record<string, string> = { control: "privilege gained (the attacker completed a call it could not complete before)", state_change: "an unprivileged caller changed a role getter (state change only; whether it ought to be protected is not shown by execution)", loss: "value lost or retained against the user (EVM-observable balances)" };

export async function processTemplateValidateStep(ctx: Ctx, step: ClaimedStep): Promise<void> {
  const a = reproduceInputSchema.parse(step.input); const env = ctx.env ?? process.env;
  const prev = (await ctx.pool.query<{ output: { tests: Array<Record<string, unknown>>; author: Record<string, unknown> } }>(
    "SELECT output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'specialist_reproduce' AND sequence = $2 AND status = 'succeeded'", [step.workflow_run_id, step.sequence - 1])).rows[0]?.output;
  if (!prev) throw new Error("the template author's step before this one has not produced a result");
  const lease = { stepId: step.id, workerId: ctx.workerId }; const store = new ResearchStore(ctx.pool);
  const snap = await sealedSnapshot(ctx.pool, store, step.workflow_run_id); const started = Date.now();
  await withHeartbeat(ctx, step, async () => {
    const source = toolSource(env); const results: Array<Record<string, unknown>> = [];
    // M3-C: when the snapshot has a recorded compile profile, forge compiles from that VERIFIED source (loaded, re-verified, validated by
    // the shared loader) instead of the test pragma. A tampered/unsupported profile throws the loader's typed error and fails the step
    // clearly — never a silent fallback. Documented temporary compat (db/drafts/s1-memory-core/README.md): where the memory-core profile
    // system is not installed (table absent), or a snapshot simply has no recorded profile (historical run), the pragma path still runs.
    // Removal condition: once the drafts are promoted, new runs must record a profile and this pragma path is deleted.
    let forgeCompile: ForgeCompile | undefined;
    if (source.mode === "image") {
      const hasProfiles = (await ctx.pool.query<{ t: string | null }>("SELECT to_regclass('research_snapshot_compile_profiles') AS t")).rows[0]?.t != null;
      if (hasProfiles && (await compileProfileOfSnapshot(ctx.pool, snap.snapshotId))) {
        forgeCompile = await forgeCompileForSnapshot(ctx.pool, { snapshotId: snap.snapshotId }, source.image);
      }
    }
    for (const t of prev.tests) {
      const hid = String(t["hypothesis_id"]);
      const primary = (await ctx.pool.query<{ span_id: string }>("SELECT span_id FROM hypothesis_evidence WHERE hypothesis_id = $1 ORDER BY (role = 'primary') DESC, span_id LIMIT 1", [hid])).rows[0]?.span_id;
      const files = (t["tests"] ?? []) as Array<{ path: string; blob_sha256: string }>;
      const inputSha = sha256Hex(`${snap.manifestSha256}|${REGISTRY_SHA256}|${JSON.stringify(files)}|${String(t["template"] ?? t["code"])}`);
      const record = async (outcome: "supports" | "weakens" | "inconclusive", rationale: string, extra: Record<string, unknown>) => {
        const id = await store.recordEvaluation(lease, { hypothesisId: hid, evaluatorId: "foundry-forge", evaluatorVersion: EVALUATOR_VERSION(), outcome, rationale: rationale.slice(0, 7900), spanIds: outcome === "inconclusive" || !primary ? [] : [primary], inputSha256: inputSha });
        results.push({ claim: t["claim"], hypothesis_id: hid, outcome, evaluation_id: id, ...extra });
      };
      if (t["none"]) { await record("inconclusive", `${String(t["code"])}: ${String(t["reason"])}. Nothing was executed.`, { code: t["code"], abstained: true }); continue; }
      if (source.mode !== "image") { await record("inconclusive", "tool_unverified: no verified tools image; nothing was executed", { code: "tool_unverified" }); continue; }
      const content = (await ctx.pool.query<{ content: Buffer }>("SELECT content FROM research_blobs WHERE content_sha256 = $1", [files[0]!.blob_sha256])).rows[0]!.content;
      if (sha256Hex(content) !== files[0]!.blob_sha256) throw new Error("a stored harness does not match its hash");
      const tpl = TEMPLATES[String(t["template"])]!; const runs: ForgeRun[] = [];
      let failure: unknown = null;
      for (let i = 0; i < 2 && !failure; i++) {
        const r = await runForgeTest({ files: [], test: { files: [{ path: files[0]!.path, content }], matchTest: String(t["match_test"]) }, forgeBin: "", solcBin: "", image: source.image, ...(forgeCompile ? { compile: { profile: forgeCompile.profile } } : {}) });
        if (!r.ok) failure = r.failure; else runs.push(r);
      }
      if (failure) { await record("inconclusive", `the harness did not run: ${JSON.stringify(failure).slice(0, 1500)}`, { code: "harness_failed", failure }); continue; }
      const d: Derived = derive(tpl, runs[0]!.results, runs[1]!.results, t["observations"] as string[], { toolsVerified: runs.every((r) => r.verified) });
      const raw = await Promise.all(runs.map(async (r) => (await store.putBlob(lease, Buffer.from(r.rawOutput, "utf8"))).sha256));
      const tool = { name: "forge", version: runs[0]!.version, manifest: runs[0]!.manifest, verified: runs.every((r) => r.verified), raw_output_blobs: raw, raw_output_sha256: runs.map((r) => r.rawOutputSha256), exit_codes: runs.map((r) => r.exitCode), stderr_tails: runs.map((r) => r.stderrTail), durations_ms: runs.map((r) => r.durationMs), results: runs.map((r) => r.results) };
      const obs = Object.entries(d.observations).map(([k, v]) => `${k}=${v}`).join(", ");
      const outcome = d.outcome === "measurement" ? "inconclusive" : d.outcome;
      const text = outcome === "supports"
        ? `Preregistered ${tpl.id} (${tpl.primary}) FIRED in two identical pinned runs (forge ${runs[0]!.version}, forge-std 1.9.7, offline, sandbox) against the ORIGINAL bytecode compiled by solc ${String((t["target_compile"] as { solc: string }).solc)} from the sealed snapshot; controls ${tpl.controls.join(", ")} passed. Effect tier ${d.effectTier}: ${EFFECT_WORDING[d.effectTier ?? ""] ?? ""}. This shows the local defect, not live exploitability. Observations: ${obs}.`
        : outcome === "weakens"
        ? `Preregistered ${tpl.id} (${tpl.primary}) did NOT fire in two identical pinned runs; reason ${d.code}. An oracle that does not fire is at most "weakens" (never contradicts). Observations: ${obs}.`
        : `Inconclusive (${d.code}) under preregistered ${tpl.id}. Observations: ${obs}.`;
      await record(outcome, text, { code: d.code, effect_tier: d.effectTier, observations: d.observations, template: tpl.id, oracle: tpl.primary, controls: tpl.controls, tool, target_compile: t["target_compile"] });
    }
    await ctx.worker.complete(step.id, { status: "validated", evaluator: { id: "foundry-forge", version: EVALUATOR_VERSION(), analysis_family: "evm-execution" }, registry_sha256: REGISTRY_SHA256, results, snapshot_id: snap.snapshotId, manifest_sha256: snap.manifestSha256, wall_ms: Date.now() - started });
    await ctx.pool.query("INSERT INTO research_effort (workflow_run_id, step_id, method, wall_ms, decision_id) VALUES ($1,$2,'foundry-forge',$3,$4)", [step.workflow_run_id, step.id, Date.now() - started, a.decisionId]);
  });
}

