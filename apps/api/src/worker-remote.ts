import { ACQUIRE_STEP_KEY, processAcquireRepositoryStep } from "./acquisition/step.js";
import type { RepositorySource } from "./acquisition/github-source.js";
import { readFileSync, unlinkSync } from "node:fs";
import { withHeartbeat } from "./analysis/solidity/step.js";
import { processResearchSlitherScanStep } from "./analysis/solidity/slither-step.js";
import { isResearchSlitherStep } from "./analysis/solidity/slither-record.js";
import { ANALYZE_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY } from "./analysis/solidity/keys.js";
import { RESEARCH_STEP_KEYS } from "./worker-api.js";
import { SLITHER_STEP_KEY } from "./analysis/solidity/keys.js";
import { slitherScanClaimable } from "./analysis/solidity/slither-step.js";
import { RunTerminalError, WorkerApiClient, WorkerTokenRejectedError } from "./worker-api-client.js";
import { intakeStepKeys } from "./worker-runtime.js";
import { runWorkerLoop, defaultLog, type WorkerLoopOptions } from "./worker-loop.js";
import { LeaseLostError } from "./step-errors.js";
import type { ClaimedStep } from "./worker.js";
import { parseWorkerToken, redactWorkerTokens } from "./worker-tokens.js";
import { progressFor } from "./step-progress.js";
import { APEX_SHADOW_STEP_KEY } from "./apex/shadow-target.js";
import { processApexShadowStep, type ShadowStepContext } from "./apex/shadow-step.js";
import { DEPENDENCY_STEP_KEY } from "./acquisition/dependencies.js";
import { processAcquireDependenciesStep } from "./acquisition/dependency-step.js";
import { acquireStepInput } from "./acquisition/step.js";
import { parseGitmodulesFull, safeSubmodulePath, sourceTree, submoduleRepository, type DependencyIo, type DependencyManifest } from "./acquisition/dependencies.js";
import { gitBlobSha1 } from "./acquisition/git-hash.js";
import type { TreeEntry } from "./acquisition/github-source.js";
import type { SealedSnapshotRef } from "./research-port.js";
import { ApprovalStatementError, parseApprovalPublicKey, SignedApprovalRefused, verifySignedApproval, type ApprovalPublicKey, type StatementStages } from "./approvals/signed.js";

/**
 * Option D's worker runtime: the same loop (runWorkerLoop) and the same step handlers as the direct worker, with the database replaced
 * by the API client. It claims only `repository_research` steps of the token's run; the API enforces that again on every call.
 */
export const EXIT_REMOTE_CONFIG = 64;
export const EXIT_TOKEN_REJECTED = 77;
/** D6: the run was cancelled (or failed) while this worker held a token for it: the worker stops at once and writes nothing more. */
export const EXIT_RUN_CANCELLED = 78;
/** Gate 1 of 0034: the run's owner-signed approval did not verify for what this worker claimed; it acquired and analysed nothing. */
export const EXIT_APPROVAL_REFUSED = 79;

export type RemoteWorkerSettings = { apiUrl: string; token: string; tokenId: string; approval: SignedApprovalPolicy };

/**
 * Gate 1 of 0034: how this worker treats approvals. "verify" (the only production mode): before ANY claimed step, the run's owner
 * signature must verify against WORKER_APPROVAL_PUBLIC_KEY (raw Ed25519 key in base64, as `approvals:sign keygen` prints it, or PEM;
 * not a secret) for the repository and commit this worker is about to work on. Without a key the worker refuses to start. Only outside
 * production, and only with WORKER_ALLOW_UNSIGNED_APPROVALS=true, may a worker run unsigned approvals (tests, local rehearsals): an
 * explicit setting, never a default, and never in production (mirrors approvalGatePolicy in worker.ts).
 */
export type SignedApprovalPolicy = { mode: "verify"; key: ApprovalPublicKey } | { mode: "unsigned_allowed" };
export function signedApprovalPolicy(env: Record<string, string | undefined>): SignedApprovalPolicy {
  const raw = env.WORKER_APPROVAL_PUBLIC_KEY?.trim();
  if (raw) {
    try { return { mode: "verify", key: parseApprovalPublicKey(raw) }; } catch (error) { throw new RemoteWorkerConfigError(`WORKER_APPROVAL_PUBLIC_KEY is ${error instanceof ApprovalStatementError ? error.message : "invalid"}`); }
  }
  if (env.NODE_ENV !== "production" && env.WORKER_ALLOW_UNSIGNED_APPROVALS === "true") return { mode: "unsigned_allowed" };
  throw new RemoteWorkerConfigError("refusing to start: WORKER_APPROVAL_PUBLIC_KEY (the owner's approval-signing public key) is not configured; a remote worker verifies every run's owner-signed approval and cannot run without it");
}

/** Which approved stage each served step needs (acquisition needs only the signed approval of the target itself). */
const STAGE_OF_STEP: Readonly<Record<string, keyof StatementStages | null>> = {
  [ACQUIRE_STEP_KEY]: null, [DEPENDENCY_STEP_KEY]: "dependencies", [ANALYZE_STEP_KEY]: "structural_analysis", [SLITHER_STEP_KEY]: "slither_scan",
  [CHALLENGE_STEP_KEY]: "structural_analysis", [DOSSIER_STEP_KEY]: "structural_analysis", [APEX_SHADOW_STEP_KEY]: "apex_shadow",
};

/**
 * Verifies the run's owner-signed approval for the step this worker claimed, BEFORE it does anything for that step. The target is what
 * this worker works on: for acquisition, the repository and ref in the claimed step's input; for every later step, the run's sealed
 * snapshot, read ONCE here (and, where the step input also names a target, e.g. APEX, the two must agree). The API's report supplies only
 * what the signature covers; any mismatch throws SignedApprovalRefused. Returns the verified snapshot (null for acquisition): the step's
 * handler is given exactly this object (pinnedReads), so no second answer of the API can change the target (review F1).
 */
export async function verifyStepApproval(client: WorkerApiClient, step: ClaimedStep, policy: SignedApprovalPolicy, now = new Date()): Promise<SealedSnapshotRef | null> {
  if (policy.mode !== "verify") return null;
  if (!(step.step_key in STAGE_OF_STEP)) throw new SignedApprovalRefused("approval_stage_not_approved", `step ${step.step_key} is not covered by any approved stage`);
  let named: { repository: string; commit: string } | null = null;
  if (typeof step.input["repository"] === "string") {
    const input = acquireStepInput.safeParse({ repository: step.input["repository"], ...(step.input["ref"] !== undefined ? { ref: step.input["ref"] } : {}) });
    if (!input.success) throw new SignedApprovalRefused("approval_not_exact_commit", "the claimed step names no valid repository and ref");
    named = { repository: input.data.repository, commit: input.data.ref ?? "(default branch)" };
  }
  let snap: SealedSnapshotRef | null = null; let target: { repository: string; commit: string };
  if (step.step_key === ACQUIRE_STEP_KEY) {
    if (!named) throw new SignedApprovalRefused("approval_not_exact_commit", "the acquisition step names no repository");
    target = named;
  } else {
    const s = await client.sealedSnapshot(step.workflow_run_id);
    snap = Object.freeze({ snapshotId: String(s.snapshotId), repository: String(s.repository), commitSha: String(s.commitSha), manifestSha256: String(s.manifestSha256) });
    target = { repository: snap.repository, commit: snap.commitSha };
    if (named && (named.repository.toLowerCase() !== target.repository.toLowerCase() || named.commit !== target.commit)) throw new SignedApprovalRefused("approval_target_mismatch", "the step names another repository or commit than the run's sealed snapshot");
  }
  verifySignedApproval(target, await client.runSignature(), policy.key, { now, stage: STAGE_OF_STEP[step.step_key] ?? null });
  return snap;
}

const targetMismatch = (message: string) => new SignedApprovalRefused("approval_target_mismatch", message);
const STRICT_SUBMODULE_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/**
 * Review F2: what the API serves as `.gitmodules` decides which repositories this worker fetches. It is used only when its bytes are the
 * git blob in the tree THIS worker fetched from GitHub for that commit (sha1("blob <len>\0" + bytes)), at every nesting level, and a
 * submodule URL only when it is exactly https://github.com/<owner>/<repo>(.git). Anything else refuses the step.
 */
export const strictDependencyIntegrity: NonNullable<DependencyIo["integrity"]> = {
  gitmodules(entries, text, where) {
    const e = entries.find((x) => x.path === ".gitmodules");
    if (!e && text === null) return;
    if (!e || e.type !== "blob" || e.mode === "120000") throw targetMismatch(`a .gitmodules was served for ${where}, but that commit's tree on GitHub has none`);
    if (text === null) throw targetMismatch(`the tree of ${where} on GitHub has a .gitmodules, but none was served`);
    if (gitBlobSha1(Buffer.from(text, "utf8")) !== e.sha) throw targetMismatch(`the .gitmodules served for ${where} is not the git blob ${e.sha} of that commit's tree on GitHub`);
  },
  url(url, where) {
    if (!STRICT_SUBMODULE_URL.test(url.trim())) throw targetMismatch(`a submodule URL of ${where} is not https://github.com/<owner>/<repo>(.git): ${url.trim().slice(0, 120)}`);
  },
};

/**
 * Review F1/F3: the reads a step handler gets in signed mode. `sealedSnapshot` answers the VERIFIED snapshot (no second API read), and the
 * bytes the worker analyses (snapshotSources, snapshotSolidityFiles) are accepted only for that snapshot and only when every file is a blob
 * of the signed commit's tree on GitHub with exactly that git blob id (one tree fetch per step, from this worker's own source).
 * Re-review NEW-2: the run's dependency context is read ONCE (the same manifest for every use in the step), and the dependency files a
 * compiler is given (dependencySolidityFiles) are accepted only as *.sol files strictly below an ACQUIRED dependency's directory, where that
 * dependency is pinned, level by level from the signed commit, by a gitlink in its parent's tree on GitHub, and only with exactly the git
 * blob id of that file in the tree of the pinned commit (all trees fetched by this worker). So no dependency file can land outside its
 * dependency directory, shadow a configuration file, or carry bytes other than the pinned commit's. Everything else is the client itself.
 */
export function pinnedReads(client: WorkerApiClient, snap: SealedSnapshotRef, source: RepositorySource): WorkerApiClient {
  const trees = new Map<string, Promise<TreeEntry[]>>();
  const treeOf = (repository: string, commit: string) => { const k = `${repository.toLowerCase()}@${commit}`; let t = trees.get(k); if (!t) { t = sourceTree(source, repository, commit).then((x) => x.entries); trees.set(k, t); } return t; };
  const blobMap = async (repository: string, commit: string) => new Map((await treeOf(repository, commit)).filter((e) => e.type === "blob" && e.mode !== "120000").map((e) => [e.path, e]));
  let tree: Promise<Map<string, TreeEntry>> | null = null;
  const blobs = () => tree ??= blobMap(snap.repository, snap.commitSha);
  let depContext: ReturnType<WorkerApiClient["dependencyContext"]> | null = null;
  const dependencyContext = (runId: string) => depContext ??= client.dependencyContext(runId);
  type Dep = DependencyManifest["dependencies"][number];
  const pinned = new Map<Dep, Promise<void>>();
  /** the dependency's pin, established from GitHub: a gitlink in its parent's tree, the parent being the signed commit or a pinned dependency */
  const verifyPin = (dep: Dep, all: readonly Dep[], depth = 0): Promise<void> => {
    let p = pinned.get(dep);
    if (!p) {
      p = (async () => {
        if (depth > 8 || dep.status !== "acquired" || !dep.repository || !dep.pinned_commit || !/^[0-9a-f]{40}$/.test(dep.pinned_commit) || !safeSubmodulePath(dep.path)) throw targetMismatch(`dependency ${String(dep.path).slice(0, 200)} is not an acquired dependency at an exact pinned commit`);
        const isRoot = dep.parent.repository.toLowerCase() === snap.repository.toLowerCase() && dep.parent.commit_sha === snap.commitSha && dep.path === dep.parent.path_in_parent;
        let parentSnapshot = snap.snapshotId;
        if (!isRoot) {
          const parentDep = all.find((d) => d !== dep && d.repository?.toLowerCase() === dep.parent.repository.toLowerCase() && d.pinned_commit === dep.parent.commit_sha && dep.path === `${d.path}/${dep.parent.path_in_parent}`);
          if (!parentDep || !parentDep.snapshot_id) throw targetMismatch(`dependency ${dep.path.slice(0, 200)} does not descend from ${snap.repository}@${snap.commitSha}`);
          await verifyPin(parentDep, all, depth + 1);
          parentSnapshot = parentDep.snapshot_id;
        }
        const where = `${dep.parent.repository}@${dep.parent.commit_sha}`;
        const parentTree = await treeOf(dep.parent.repository, dep.parent.commit_sha); // the parent is the signed commit or an already verified pin
        const link = parentTree.find((e) => e.path === dep.parent.path_in_parent && e.type === "commit" && e.mode === "160000");
        if (!link || link.sha !== dep.pinned_commit) throw targetMismatch(`the tree of ${where} on GitHub does not pin ${dep.pinned_commit} at ${dep.parent.path_in_parent.slice(0, 200)}`);
        // the repository NAME too: the parent's .gitmodules (bytes verified against its git blob) must give exactly this repository's https URL
        const gm = (await client.snapshotConfigFiles(parentSnapshot))[".gitmodules"] ?? null;
        strictDependencyIntegrity.gitmodules(parentTree, gm, where);
        const decl = parseGitmodulesFull(gm ?? "").filter((d) => d.path === dep.parent.path_in_parent);
        if (decl.length !== 1 || !decl[0]!.url) throw targetMismatch(`the .gitmodules of ${where} does not declare exactly one URL for ${dep.parent.path_in_parent.slice(0, 200)}`);
        strictDependencyIntegrity.url(decl[0]!.url, where);
        const named = submoduleRepository(decl[0]!.url, dep.parent.repository);
        if (!named.ok || named.repository.toLowerCase() !== dep.repository.toLowerCase()) throw targetMismatch(`the .gitmodules of ${where} names another repository for ${dep.parent.path_in_parent.slice(0, 200)} than the manifest's ${dep.repository}`);
      })();
      pinned.set(dep, p);
    }
    return p;
  };
  const checkDependencyFiles = async (runId: string, files: Array<{ path: string; content: Buffer }>) => {
    if (!files.length) return;
    const ctx = await dependencyContext(runId);
    if (!ctx) throw targetMismatch("dependency files were served for a run with no dependency manifest");
    const acquired = ctx.manifest.dependencies.filter((d) => d.status === "acquired");
    for (const f of files) {
      if (!f.path.endsWith(".sol")) throw targetMismatch(`the API served a dependency file that is not Solidity: ${f.path.slice(0, 200)}`);
      const dep = acquired.filter((d) => f.path.startsWith(`${d.path}/`)).sort((a, b) => b.path.length - a.path.length)[0];
      if (!dep) throw targetMismatch(`the API served ${f.path.slice(0, 200)}, which lies under no acquired dependency directory`);
      const rel = f.path.slice(dep.path.length + 1);
      if (!safeSubmodulePath(rel)) throw targetMismatch(`the dependency file path ${f.path.slice(0, 200)} is not a plain relative path`);
      await verifyPin(dep, ctx.manifest.dependencies);
      const e = (await blobMap(dep.repository!, dep.pinned_commit!)).get(rel);
      if (!e || gitBlobSha1(f.content) !== e.sha) throw targetMismatch(`the API served ${f.path.slice(0, 200)} with content that is not the git blob of ${rel.slice(0, 200)} in ${dep.repository}@${dep.pinned_commit}`);
    }
  };
  const check = async (snapshotId: string, files: Array<{ path: string; bytes: Buffer }>) => {
    if (snapshotId !== snap.snapshotId) throw targetMismatch("the step asked for another snapshot than the verified one");
    const known = await blobs();
    for (const f of files) {
      // round 3 NEW-4: only Solidity sources are analysed; a genuine hardhat.config.js or foundry.toml of the signed commit is still refused
      if (!f.path.endsWith(".sol")) throw targetMismatch(`the API served ${f.path.slice(0, 200)} as a source to analyse, which is not a Solidity file`);
      const e = known.get(f.path);
      if (!e) throw targetMismatch(`the API served ${f.path.slice(0, 200)}, which is not a file of ${snap.repository}@${snap.commitSha} on GitHub`);
      if (gitBlobSha1(f.bytes) !== e.sha) throw targetMismatch(`the API served ${f.path.slice(0, 200)} with content that is not the git blob ${e.sha} of ${snap.repository}@${snap.commitSha}`);
    }
  };
  return new Proxy(client, {
    get(target, prop) {
      if (prop === "sealedSnapshot") return async () => snap;
      if (prop === "snapshotSources") return async (id: string) => { const r = await target.snapshotSources(id); await check(id, r.map((f) => ({ path: f.path, bytes: Buffer.from(f.text, "utf8") }))); return r; };
      if (prop === "snapshotSolidityFiles") return async (id: string) => { const r = await target.snapshotSolidityFiles(id); await check(id, r.map((f) => ({ path: f.path, bytes: f.content }))); return r; };
      if (prop === "dependencyContext") return dependencyContext;
      if (prop === "dependencySolidityFiles") return async (runId: string) => { const r = await target.dependencySolidityFiles(runId); await checkDependencyFiles(runId, r); return r; };
      const v = Reflect.get(target, prop, target) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

/** Environment names that would hand a remote worker a database connection. Any of them present refuses the start. */
const DATABASE_ENV = /^(DATABASE_URL|WORKER_DATABASE_URL|DIRECT_DATABASE_URL|TEST_DATABASE_URL|PG(HOST|HOSTADDR|PORT|DATABASE|USER|PASSWORD|PASSFILE|SERVICE|SERVICEFILE|SSLKEY|SSLCERT))$|DATABASE_URL$|_DB_URL$/;
const POSTGRES_VALUE = /^postgres(ql)?:\/\//i;

export class RemoteWorkerConfigError extends Error {
  constructor(message: string) { super(message); this.name = "RemoteWorkerConfigError"; }
}

/**
 * Parses WORKER_STORE=api settings. Refuses any database URL or libpq connection variable in the environment. Never echoes the token.
 *
 * D6: the token is NEVER taken from the environment. It is read once from the file WORKER_API_TOKEN_FILE (or from stdin when that is
 * "-"), and the file is unlinked afterwards where possible. A WORKER_API_TOKEN variable refuses the start (it would sit in
 * /proc/<pid>/environ for the life of the process, readable by anything that runs as the same user). `readStdin` is injectable for tests.
 */
export function remoteWorkerSettings(env: Record<string, string | undefined>, io: { readStdin?: () => string; unlink?: (path: string) => void; readFile?: (path: string) => string } = {}): RemoteWorkerSettings & { tokenSource: string; tokenFileRemoved: boolean | null } {
  if (env.WORKER_STORE !== "api") throw new RemoteWorkerConfigError("remote mode requires WORKER_STORE=api");
  const dbVars = Object.entries(env).filter(([k, v]) => v !== undefined && v !== "" && (DATABASE_ENV.test(k) || POSTGRES_VALUE.test(v.trim()))).map(([k]) => k);
  if (dbVars.length) throw new RemoteWorkerConfigError(`refusing to start in remote mode: database connection settings are present (${dbVars.sort().join(", ")}); a remote worker must hold no database credential`);
  if (env.WORKER_API_TOKEN !== undefined) throw new RemoteWorkerConfigError("refusing to start in remote mode: WORKER_API_TOKEN is set in the environment; deliver the token in a file (WORKER_API_TOKEN_FILE) or on stdin (WORKER_API_TOKEN_FILE=-), never in an environment variable");
  const raw = env.WORKER_API_URL?.trim();
  if (!raw) throw new RemoteWorkerConfigError("WORKER_API_URL is required in remote mode");
  let url: URL;
  try { url = new URL(raw); } catch { throw new RemoteWorkerConfigError("WORKER_API_URL is not a URL"); }
  if (url.username || url.password || url.search || url.hash) throw new RemoteWorkerConfigError("WORKER_API_URL must not carry credentials, a query or a fragment");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const privateHost = host === "localhost" || host === "127.0.0.1" || host === "::1" || /\.(internal|flycast)$/.test(host) || /^fdaa:/i.test(host);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && privateHost)) throw new RemoteWorkerConfigError("WORKER_API_URL must be https, or http only to a loopback or Fly private-network (.internal, .flycast, fdaa::) host");
  const file = env.WORKER_API_TOKEN_FILE?.trim();
  if (!file) throw new RemoteWorkerConfigError("WORKER_API_TOKEN_FILE is required in remote mode (a file holding the token, or - for stdin)");
  let text: string;
  try { text = file === "-" ? (io.readStdin ?? (() => readFileSync(0, "utf8")))() : (io.readFile ?? ((p: string) => readFileSync(p, "utf8")))(file); }
  catch (error) { throw new RemoteWorkerConfigError(`the token could not be read from ${file === "-" ? "stdin" : "WORKER_API_TOKEN_FILE"} (${(error as NodeJS.ErrnoException).code ?? "error"})`); }
  let removed: boolean | null = null;
  if (file !== "-") { try { (io.unlink ?? unlinkSync)(file); removed = true; } catch { removed = false; } } // a read-only mount (e.g. a secret volume) cannot be unlinked
  const token = text.trim();
  const parsed = parseWorkerToken(token);
  if (!parsed) throw new RemoteWorkerConfigError("the token file does not hold a worker capability token");
  // D6 on platforms that also export secrets as environment variables (e.g. a Fly secret delivered as a file may ALSO be in the machine
  // environment): the token must not be in this process's environment under ANY name. Fail closed and name the variable, never the value.
  const leaked = Object.entries(env).filter(([, v]) => typeof v === "string" && v.trim() === token).map(([k]) => k);
  if (leaked.length) throw new RemoteWorkerConfigError(`refusing to start: the worker token is also present in the environment as ${leaked.join(", ")}; deliver it only as a file`);
  // gate 1 of 0034, last: fail closed without the owner's approval-signing public key (production can never opt out)
  const approval = signedApprovalPolicy(env);
  return { apiUrl: url.toString(), token, tokenId: parsed.tokenId, tokenSource: file === "-" ? "stdin" : "file", tokenFileRemoved: removed, approval };
}

/** The step keys a remote worker asks for: the research subset of what the switches enable (the same switches as the direct worker). */
export function remoteStepKeys(env: Record<string, string | undefined>): string[] {
  // slither_scan is also an engine-loop key: a remote worker asks for it only when the research Slither stage itself is claimable
  return intakeStepKeys(env).filter((k) => (RESEARCH_STEP_KEYS as readonly string[]).includes(k) && (k !== SLITHER_STEP_KEY || slitherScanClaimable(env)));
}

export type RemoteStop = "aborted" | "run_finished" | "run_cancelled" | "token_rejected" | "approval_refused";

/**
 * One claimed step. Acquisition and the optional Slither stage run here (they handle untrusted archives and an external tool); for the
 * analysis, challenge and dossier steps the worker computes NOTHING that is trusted: it names the run's sealed snapshot and the API
 * recomputes the analysis, runs the validators and builds the dossier itself (D1, D3), while this worker keeps the lease alive.
 */
export async function executeRemoteStep(client: WorkerApiClient, workerId: string, step: ClaimedStep,
  options: { source: RepositorySource; env?: Record<string, string | undefined>; heartbeatMs?: number; /** default: signedApprovalPolicy(env) */ approval?: SignedApprovalPolicy;
    /** tests only: the shadow stage's compute and limits */ shadow?: Pick<ShadowStepContext, "compute" | "computeLimits" | "shadowLimits"> }): Promise<void> {
  const env = options.env ?? process.env; const beat = options.heartbeatMs ? { heartbeatMs: options.heartbeatMs } : {};
  const approval = options.approval ?? signedApprovalPolicy(env); // throws (fails closed) before anything when no key is configured
  client.scopeToStep(step.id); client.adoptStep(step);
  try {
    // gate 1 of 0034: nothing is acquired, fetched or analysed for this step unless the owner's signature verifies for it
    const verified = await verifyStepApproval(client, step, approval);
    // every handler below reads the target through `reads`: in signed mode the verified snapshot and GitHub-checked bytes, never a fresh answer
    const reads = verified ? pinnedReads(client, verified, options.source) : client;
    const integrity = approval.mode === "verify" ? { integrity: strictDependencyIntegrity } : {};
    if (step.step_key === ACQUIRE_STEP_KEY) await processAcquireRepositoryStep({ worker: client, workerId, source: options.source, store: client, ...beat }, step);
    else if (step.step_key === DEPENDENCY_STEP_KEY) {
      // C3: each dependency is acquired HERE through the same untrusted-archive path as the repository itself, and sealed only after the
      // API verified it against GitHub and against the pin in the parent tree; the worker reports only the digest it reached and the
      // failures it observed, and the API re-derives the manifest itself
      await processAcquireDependenciesStep({ worker: client, workerId, source: options.source, store: client, reads, ...beat, ...integrity,
        completion: (snap, m) => ({ status: "dependencies_resolved", snapshot_id: snap.snapshotId, dependency_manifest_digest: m.digest,
          failures: m.dependencies.filter((d) => d.status === "unavailable" || d.status === "too_large").map((d) => ({ path: d.path, code: d.status, reason: (d.reason ?? "").slice(0, 400) })) }) }, step);
    }
    else if (isResearchSlitherStep(step)) await processResearchSlitherScanStep({ worker: client, workerId, store: client, reads, env, ...beat }, step);
    else if (step.step_key === APEX_SHADOW_STEP_KEY) {
      // APEX runs HERE, in this worker's own bounded child, on the in-scope files of the sealed snapshot; its report goes through the ONE
      // allow-listed operation and is stored as worker-reported; the API derives the step's output from that record
      await processApexShadowStep({ worker: client, workerId, ...beat, mode: "remote", reads, ...(options.shadow ?? {}), sink: {
        record: (stepId, report) => client.reportApexShadow(stepId, report as unknown as Record<string, unknown>),
        complete: (stepId, sha, unrecorded) => client.complete(stepId, { status: "apex_shadow_finished", report_sha256: sha, ...(unrecorded ? { unrecorded } : {}) }),
      } }, step);
    }
    else if (API_DERIVED[step.step_key]) {
      const snap = await reads.sealedSnapshot(step.workflow_run_id);
      // the worker computes nothing here: it reports only that the API is now deriving the step (one request, no count to report)
      const progress = progressFor(client, step.id); progress.report("awaiting_api_derivation", 0, 1, "api_requests"); await progress.flush();
      await withHeartbeat({ worker: client, ...beat }, step, () => client.complete(step.id, { status: API_DERIVED[step.step_key]!, snapshot_id: snap.snapshotId }));
    } else throw new Error(`step ${step.step_key} is not served to a remote worker`);
  } finally { client.scopeToStep(null); }
}
const API_DERIVED: Record<string, string> = { [ANALYZE_STEP_KEY]: "structure_analyzed", [CHALLENGE_STEP_KEY]: "leads_challenged", [DOSSIER_STEP_KEY]: "dossier_built" };

export async function runRemoteResearchWorker(
  client: WorkerApiClient, workerId: string, signal: AbortSignal,
  options: WorkerLoopOptions & { source: RepositorySource; env?: Record<string, string | undefined>; heartbeatMs?: number; approval?: SignedApprovalPolicy },
): Promise<{ stop: RemoteStop; detail?: string }> {
  const env = options.env ?? process.env;
  const approval = options.approval ?? signedApprovalPolicy(env); // fails closed before the first claim
  const inner = new AbortController();
  const abort = () => inner.abort(); signal.addEventListener("abort", abort, { once: true });
  let stop: { stop: RemoteStop; detail?: string } = { stop: "aborted" };
  const log = options.log ?? defaultLog;
  const halt = (error: unknown): boolean => {
    if (error instanceof WorkerTokenRejectedError) { stop = { stop: "token_rejected", detail: error.code }; inner.abort(); return true; }
    if (error instanceof RunTerminalError) { stop = error.runStatus === "succeeded" || error.runStatus === null ? { stop: "run_finished" } : { stop: "run_cancelled", detail: error.runStatus }; inner.abort(); return true; }
    return false;
  };
  try {
    await runWorkerLoop({
      reapExhaustedLeases: async () => 0, // the API reaps; a run-scoped worker never touches other runs' leases
      claimNext: async () => {
        try { return await client.claimNext(remoteStepKeys(env)); } catch (error) { if (halt(error)) return null; throw error; }
      },
      fail: async (stepId, reason, retryable) => {
        try { await client.fail(stepId, redactWorkerTokens(reason), retryable); } catch (error) { if (halt(error)) throw new LeaseLostError("token no longer valid; the step is recovered by lease expiry"); throw error; }
      },
      execute: async (step) => {
        try { await executeRemoteStep(client, workerId, step, { source: options.source, env, approval, ...(options.heartbeatMs ? { heartbeatMs: options.heartbeatMs } : {}) }); } catch (error) {
          // a rejected token or a finished run ends the worker; the step (if still ours) is recovered by lease expiry, never failed by us
          if (halt(error)) throw new LeaseLostError(`stopping: ${error instanceof Error ? error.message : String(error)}`);
          // gate 1: the loop records the refusal as a permanent failure of the step (the run fails), then the worker stops (exit 79)
          if (error instanceof SignedApprovalRefused) { stop = { stop: "approval_refused", detail: error.code }; inner.abort(); }
          throw error;
        }
      },
      maxAttempts: client.maxAttempts,
    }, inner.signal, { ...options, log });
  } finally {
    signal.removeEventListener("abort", abort);
  }
  return stop;
}
