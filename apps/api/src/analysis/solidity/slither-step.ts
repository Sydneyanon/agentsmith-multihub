import { tmpdir } from "node:os";
import type { ClaimedStep } from "../../worker.js";
import { DryRunViolation } from "../../engine/effects.js";
import { recordSlitherLeads, runSlither } from "../../engine/tools/slither.js";
import type { ToolFailure } from "../../engine/tools/run-tool.js";
import { SLITHER_SCAN_SWITCH, SLITHER_VERSION } from "./keys.js";
import { isResearchSlitherStep } from "./slither-record.js";
import { researchContext, withHeartbeat, type AnyAnalysisStepContext } from "./step.js";
import { usableRemappings } from "../../acquisition/dependencies.js";
import { LEAD_KEY_SCHEMA, leadKeysOf, LeadSourceIndex } from "./lead-identity.js";
import { modelReadRecord, readSharedModelRef } from "./shared-model.js";
import { toolSource, TOOLS_ROOT_ENV } from "../../engine/tools/tools-image.js";

/**
 * The OPTIONAL `slither_scan` stage of a `repository_research` run (between analyze_structure and challenge_leads). It exists only in
 * runs created with `slitherScan` (which requires `structuralAnalysis`), and a worker claims it only when SLITHER_SCAN_ENABLED=true AND
 * AGENTSMITH_SLITHER_BIN and AGENTSMITH_SOLC_BIN are set (see `slitherScanClaimable`). It does not depend on the engine loop or on any
 * draft migration: it reads only the run's sealed, hash-verified snapshot (files written byte for byte from research_blobs into a
 * private temporary directory by the existing runner) and writes only through the research store under the step lease.
 *
 * The runner is the existing pinned one (engine/tools/slither.ts): exact version check, solc passed explicitly, fixed arguments, a
 * minimal environment (PATH and a private HOME), a hard timeout. Mapped detections become plane-1 hypotheses with generator
 * `slither@<version>` through the SAME mapping the engine loop uses (`recordSlitherLeads`); informational detectors are counted only.
 *
 * A tool failure never fails the run: the step SUCCEEDS with `status: "abstained"` and the failure code, and the dossier's coverage and
 * limitations say that Slither abstained and why. A missing tool is an abstention, never an empty "no findings".
 */
export const SLITHER_SCAN_ROLE = "external_producer";
type Env = Record<string, string | undefined>;
const set = (v: string | undefined) => typeof v === "string" && v.trim().length > 0;
/** The worker may claim the stage only with the explicit switch (exactly "true") AND tools: a tools image (C4; verified when the step
 *  runs) or both pinned binaries configured (unverified stand-in mode). */
export function slitherScanClaimable(env: Env): boolean {
  return env[SLITHER_SCAN_SWITCH] === "true" && (set(env[TOOLS_ROOT_ENV]) || (set(env["AGENTSMITH_SLITHER_BIN"]) && set(env["AGENTSMITH_SOLC_BIN"])));
}

/** Resource limits. Defaults: 300 s per Slither invocation, 900 s in total, 16 MiB of output per invocation, at most 1000 stored leads. */
export const SLITHER_SCAN_DEFAULTS = { timeoutMs: 300_000, totalTimeoutMs: 900_000, maxOutputBytes: 16 * 1024 * 1024, maxLeads: 1000 } as const;
const LIMIT_ENV = [
  ["timeoutMs", "SLITHER_SCAN_TIMEOUT_MS", 1_000, 3_600_000],
  ["totalTimeoutMs", "SLITHER_SCAN_TOTAL_TIMEOUT_MS", 1_000, 7_200_000],
  ["maxOutputBytes", "SLITHER_SCAN_MAX_OUTPUT_BYTES", 65_536, 64 * 1024 * 1024],
] as const;
export type SlitherScanLimits = { timeoutMs: number; totalTimeoutMs: number; maxOutputBytes: number; maxLeads: number; ignored?: string[] };
/** A value that is not an integer within its bounds is ignored (the default applies) and named in `ignored`, never silently stretched. */
export function slitherScanLimits(env: Env): SlitherScanLimits {
  const out: SlitherScanLimits = { ...SLITHER_SCAN_DEFAULTS }; const ignored: string[] = [];
  for (const [key, name, min, max] of LIMIT_ENV) {
    const raw = env[name]; if (raw === undefined || raw === "") continue;
    const n = /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
    if (Number.isSafeInteger(n) && n >= min && n <= max) out[key] = n; else ignored.push(name);
  }
  if (out.totalTimeoutMs < out.timeoutMs) out.timeoutMs = out.totalTimeoutMs;
  return ignored.length ? { ...out, ignored } : out;
}

const passive = { execution_mode: "passive_only", authorization_status: "unverified", active_testing_allowed: false } as const;
/** the private working directory differs per run; it is never recorded */
const scrub = (s: string) => s.split(tmpdir()).join("<tmp>").replace(/<tmp>\/agentsmith-tool-[A-Za-z0-9]+/g, "<snapshot>").slice(0, 2000);

export async function processResearchSlitherScanStep(context: AnyAnalysisStepContext, step: ClaimedStep): Promise<void> {
  if (!isResearchSlitherStep(step)) throw new Error("not a repository_research slither_scan step");
  const ctx = researchContext(context);
  const env = ctx.env ?? process.env;
  const { store, reads } = ctx; const snap = await reads.sealedSnapshot(step.workflow_run_id);
  const lease = { stepId: step.id, workerId: ctx.workerId };
  const limits = slitherScanLimits(env);
  const base = { producer: "slither", pinned_version: SLITHER_VERSION, snapshot_id: snap.snapshotId, repository: snap.repository, commit_sha: snap.commitSha, manifest_sha256: snap.manifestSha256, limits, ...passive };
  await withHeartbeat(ctx, step, async () => {
    const started = Date.now();
    const abstain = (failure: ToolFailure, durationMs: number) => ctx.worker.complete(step.id, {
      status: "abstained", abstention: { code: failure.code, detail: scrub(failure.detail) }, generator: null, hypothesis_ids: [], leads: [], leads_by_class: {},
      wall_ms: durationMs, ...base,
    });
    // the claim gate is the worker's key selection; this re-check covers a worker that reached the step another way (e.g. the
    // engine loop's key list): without the switch and both binaries the stage abstains explicitly instead of running or passing silently
    if (env[SLITHER_SCAN_SWITCH] !== "true") { await abstain({ code: "tool_unavailable", detail: `${SLITHER_SCAN_SWITCH} is not "true" on the worker that claimed this step` }, 0); return; }
    // C4: a configured tools image must verify against the lock (every installed byte re-hashed); there is no fallback
    const source = toolSource(env);
    if (source.mode === "refused") { await abstain({ code: "tool_unverified", detail: `the tools image does not verify, nothing was run: ${source.reason}` }, Date.now() - started); return; }
    const image = source.mode === "image" ? source.image : undefined;
    const slitherBin = env["AGENTSMITH_SLITHER_BIN"]; const solcBin = env["AGENTSMITH_SOLC_BIN"];
    if (!image && (!set(slitherBin) || !set(solcBin))) { await abstain({ code: "tool_unavailable", detail: "no tools image (AGENTSMITH_TOOLS_ROOT) and AGENTSMITH_SLITHER_BIN or AGENTSMITH_SOLC_BIN is not set on this worker" }, 0); return; }
    // ONLY the sealed snapshot: the stored bytes of its Solidity files (the snapshot was verified above)
    const files = await reads.snapshotSolidityFiles(snap.snapshotId);
    // C1: the SAME shared protocol model the analysis stored, read by hash and re-hashed. C3: when the run resolved its dependencies, the
    // model's import facts decide whether the project can compile at all; an import behind an unavailable dependency is an explicit
    // abstention naming it, never a silent compile attempt. Runs without a dependency stage behave exactly as before.
    const model = readSharedModelRef(await reads.sharedProtocolModel(step.workflow_run_id));
    const protocolModel = model.available ? { protocol_model: modelReadRecord(model, "import resolution and dependency availability before compiling") } : {};
    const deps = await reads.dependencyContext(step.workflow_run_id);
    let dependencyFiles: Array<{ path: string; content: Buffer }> = []; let remappings: string[] = []; let dependencies: Record<string, unknown> = {};
    if (deps) {
      const ext = model.available && model.doc.sections.external_dependencies.status === "computed" ? model.doc.sections.external_dependencies : null;
      if (ext && ext.dependency_set.status === "computed" && ext.dependency_set.digest !== deps.manifest.digest) throw new Error("the shared protocol model was built from another dependency manifest than the run records; refusing to compile");
      const unresolved = (ext?.imports ?? []).filter((i) => i.resolution === "unresolved");
      dependencies = { dependencies: { manifest_digest: deps.manifest.digest, acquired: deps.manifest.dependencies.filter((d) => d.status === "acquired").map((d) => d.path), limitations: deps.manifest.limitations.length, unresolved_imports: unresolved.length } };
      if (unresolved.length) {
        const first = unresolved[0]!;
        const names = [...new Set(unresolved.map((i) => i.dependency ?? i.path))].slice(0, 8).join(", ");
        await ctx.worker.complete(step.id, { status: "abstained", abstention: { code: "dependency_unavailable", detail: scrub(`cannot compile: dependency ${first.dependency ?? first.path} unavailable (${first.reason ?? "unresolved import"}); ${unresolved.length} import statement(s) of the analysed sources cannot be resolved [${names}]`) },
          generator: null, hypothesis_ids: [], leads: [], leads_by_class: {}, wall_ms: 0, ...protocolModel, ...dependencies, ...base });
        return;
      }
      dependencyFiles = await reads.dependencySolidityFiles(step.workflow_run_id); remappings = usableRemappings(deps.manifest);
      dependencies = { dependencies: { ...(dependencies["dependencies"] as object), remappings, dependency_files: dependencyFiles.length } };
    }
    let r: Awaited<ReturnType<typeof runSlither>>;
    try {
      r = await runSlither({ files, slitherBin: slitherBin ?? "", solcBin: solcBin ?? "", ...(image ? { image } : {}), timeoutMs: limits.timeoutMs, totalTimeoutMs: limits.totalTimeoutMs, maxOutputBytes: limits.maxOutputBytes, ...(deps ? { dependencyFiles, remappings } : {}) });
    } catch (e) {
      if (e instanceof DryRunViolation) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      r = { ok: false, failure: { code: /unsafe snapshot path/.test(msg) ? "input_invalid" : "crashed", detail: msg }, durationMs: Date.now() - started };
    }
    if (!r.ok) { await ctx.worker.complete(step.id, { status: "abstained", abstention: { code: r.failure.code, detail: scrub(r.failure.detail) }, generator: null, hypothesis_ids: [], leads: [], leads_by_class: {}, wall_ms: r.durationMs, ...(r.manifest ? { tool_manifest: r.manifest } : {}), ...protocolModel, ...dependencies, ...base }); return; }
    const rawBlob = Buffer.byteLength(r.rawOutput) <= 1_048_576 ? (await store.putBlob(lease, Buffer.from(r.rawOutput, "utf8"))).sha256 : null;
    // the whole snapshot is in scope: every contract Slither reports on, anchored only where the location exists in the snapshot
    const rec = await recordSlitherLeads(store, lease, { snapshotId: snap.snapshotId, run: r, paths: new Set(files.map((f) => f.path)), includeContract: () => true, maxLeads: limits.maxLeads });
    const byClass: Record<string, number> = {}; for (const l of rec.leads) byClass[l.class] = (byClass[l.class] ?? 0) + 1;
    const informational = Object.values(rec.unmapped).reduce((a, b) => a + b, 0);
    await ctx.worker.complete(step.id, {
      status: "tool_completed", generator: `slither@${r.version}`,
      tool: { name: "slither", version: r.version, solc_version: r.solcVersion, args: r.args, input_manifest_sha256: r.inputManifestSha256, raw_output_sha256: r.rawOutputSha256, raw_output_blob: rawBlob, exit_codes: r.exitCodes, duration_ms: r.durationMs,
        // C4 provenance: every binary used, by sha256; verified only when it came from the lock-verified image; the sandbox it ran in
        manifest: r.manifest, verified: r.verified, ...(r.sandbox ? { sandbox: r.sandbox } : {}) },
      // C4: per-file compiler selection; a file that was not compiled is an explicit abstention with its reason
      ...(r.compilations ? { compilations: r.compilations.map((c) => ({ ...c, ...(c.detail ? { detail: scrub(c.detail).slice(0, 600) } : {}) })), file_abstentions: r.compilations.filter((c) => c.outcome !== "compiled").length } : {}),
      hypothesis_ids: rec.leads.map((l) => l.hypothesisId), leads: rec.leads, leads_by_class: byClass,
      detections_total: r.detections.length, informational_detections: informational, unmapped_detectors: rec.unmapped, outside_snapshot_contracts: rec.outside, unanchored: rec.unanchored, leads_not_recorded: rec.notRecorded, non_production_leads_excluded: rec.nonProduction,
      wall_ms: Date.now() - started,
      // C2: the lead key of each lead (the same derivation as the specialists'), so the same issue from both engines is ONE investigation
      ...(model.available ? { lead_key_scheme: LEAD_KEY_SCHEMA, lead_keys: leadKeysOf(new LeadSourceIndex(files.map((f) => ({ path: f.path, text: f.content.toString("utf8") })), model.doc, { model_sha256: model.sha256, repository: snap.repository, commit_sha: snap.commitSha, manifest_sha256: snap.manifestSha256 }),
        rec.leads.map((l) => ({ id: l.hypothesisId, class: l.class, file: l.file, line: l.line, contract: l.contract, function: l.function, mechanismLines: l.mechanism_lines ?? [], written: l.written ?? [], pointerSource: "worker_reported" as const }))) } : {}),
      ...protocolModel, ...dependencies, ...base,
    });
  });
}

