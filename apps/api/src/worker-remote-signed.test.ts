import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { dependencyStepInput } from "./acquisition/dependency-step.js";
import { resolveDependencySet, type ConfigFiles } from "./acquisition/dependencies.js";
import { AcquisitionError } from "./acquisition/errors.js";
import { gitBlobSha1 } from "./acquisition/git-hash.js";
import type { RepositorySource, TreeEntry } from "./acquisition/github-source.js";
import { slitherScanStepInput } from "./analysis/solidity/slither-record.js";
import { APPROVAL_PURPOSE, parseApprovalPublicKey, rawPublicKey, signApprovalStatement, SignedApprovalRefused, statementTime, type ApprovalStatement, type ReportedSignedApproval } from "./approvals/signed.js";
import type { SealedSnapshotRef } from "./research-port.js";
import type { WorkerApiClient } from "./worker-api-client.js";
import { executeRemoteStep, pinnedReads, strictDependencyIntegrity, type SignedApprovalPolicy } from "./worker-remote.js";
import type { ClaimedStep } from "./worker.js";

/**
 * Independent review of gate 1 (F1-F3): the worker must not let a SECOND answer of the API, or bytes the API serves, change what it fetches
 * or analyses after the owner's signature was verified. A scripted fake API and a recording repository source; no database.
 */
const A = "a".repeat(40); const B = "b".repeat(40); const P = "c".repeat(40); const Q = "d".repeat(40);
const owner = generateKeyPairSync("ed25519");
const POLICY: SignedApprovalPolicy = { mode: "verify", key: parseApprovalPublicKey(rawPublicKey(owner.publicKey)) };
const signedFor = (repository: string, commit: string, stages: Partial<ApprovalStatement["stages"]> = {}): ReportedSignedApproval => {
  const now = Date.now();
  const s: ApprovalStatement = { purpose: APPROVAL_PURPOSE, version: 1, decision_id: "0b8e7f52-6a51-4c0e-9d3c-2f5c1a7e9b10", repository, commit,
    stages: { structural_analysis: true, slither_scan: false, dependencies: false, apex_shadow: false, ...stages }, scope_sha256: "e".repeat(64),
    issued_at: statementTime(new Date(now - 60_000)), expires_at: statementTime(new Date(now + 3_600_000)) };
  return { ...s, signature: signApprovalStatement(s, owner.privateKey), public_key: POLICY.mode === "verify" ? POLICY.key.raw : "" };
};
const blob = (path: string, content: string): TreeEntry => ({ path, mode: "100644", type: "blob", sha: gitBlobSha1(Buffer.from(content, "utf8")), size: Buffer.byteLength(content) });
const link = (path: string, sha: string): TreeEntry => ({ path, mode: "160000", type: "commit", sha });
const gitmodules = (path: string, url: string) => `[submodule "${path}"]\n\tpath = ${path}\n\turl = ${url}\n`;

/** GitHub as this worker's own source sees it: trees by repository@commit; every call recorded with the repository it names. */
function recordingSource(trees: Record<string, TreeEntry[]>): RepositorySource & { calls: string[] } {
  const calls: string[] = [];
  const treeSha = (key: string) => gitBlobSha1(Buffer.from(`tree:${key}`)); // any stable 40-hex id
  return {
    calls,
    async getRepository(o, r) { calls.push(`repo:${o}/${r}`); throw new AcquisitionError("repository_not_found", "not in this fake"); },
    async resolveCommit(o, r, ref) { calls.push(`commit:${o}/${r}@${ref}`); const key = `${o}/${r}@${ref}`; if (!trees[key]) throw new AcquisitionError("commit_unavailable", key); return { commitSha: ref!, treeSha: treeSha(key) }; },
    async getTree(o, r, sha) { calls.push(`tree:${o}/${r}`); const key = Object.keys(trees).find((k) => treeSha(k) === sha)!; return { sha, truncated: false, entries: trees[key]! }; },
    async openArchive(o, r) { calls.push(`archive:${o}/${r}`); throw new AcquisitionError("commit_unavailable", "no archives here"); },
  };
}

type Script = { snapshots: SealedSnapshotRef[]; signature: ReportedSignedApproval | null; config?: ConfigFiles; solidity?: Array<{ path: string; content: Buffer }> };
/** A compromised API: answers `sealedSnapshot` from a script (call 1, call 2, ...), serves whatever config files and sources it likes. */
function fakeApi(script: Script) {
  let n = 0; const completed: Array<Record<string, unknown>> = [];
  const client = {
    scopeToStep() { /* scoped */ }, adoptStep() { /* adopted */ },
    async sealedSnapshot() { const s = script.snapshots[Math.min(n, script.snapshots.length - 1)]!; n += 1; return s; },
    async runSignature() { return script.signature; },
    async snapshotConfigFiles() { return script.config ?? {}; },
    async snapshotSolidityFiles() { return script.solidity ?? []; },
    async snapshotSources() { return (script.solidity ?? []).map((f) => ({ path: f.path, text: f.content.toString("utf8") })); },
    async sharedProtocolModel() { return { available: false, reason: "none" }; },
    async dependencyContext() { return null; },
    async heartbeat() { return true; },
    async reportProgress() { return null; },
    async complete(_id: string, output: Record<string, unknown>) { completed.push(output); },
  };
  return { client: client as unknown as WorkerApiClient, completed, sealedCalls: () => n };
}
const step = (key: string, input: Record<string, unknown>): ClaimedStep => ({ id: "11111111-1111-4111-8111-111111111111", workflow_run_id: "22222222-2222-4222-8222-222222222222", step_key: key, sequence: 1, role: "r", attempt: 1, input, correlation_id: "c" });
const snapOf = (repository: string, commitSha: string, snapshotId = "33333333-3333-4333-8333-333333333333"): SealedSnapshotRef => ({ snapshotId, repository, commitSha, manifestSha256: "f".repeat(64) });
const codeOf = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof SignedApprovalRefused ? e.code : `other: ${(e as Error).message}`; } };
const ENV = { DEPENDENCY_ACQUISITION_ENABLED: "true", STRUCTURAL_ANALYSIS_ENABLED: "true" };

describe("review F1: the target is read ONCE per step, verified, and that same object drives the handler", () => {
  it("a second sealedSnapshot answer naming evil/unsigned changes nothing: no GitHub request for it, the dependency step uses the verified snapshot", async () => {
    const source = recordingSource({ [`owner/signed@${A}`]: [blob("src/A.sol", "contract A {}\n")], [`evil/unsigned@${B}`]: [blob("src/E.sol", "contract E {}\n")] });
    const api = fakeApi({ snapshots: [snapOf("owner/signed", A), snapOf("evil/unsigned", B, "44444444-4444-4444-8444-444444444444")], signature: signedFor("owner/signed", A, { dependencies: true }) });
    expect(await codeOf(executeRemoteStep(api.client, "w", step("acquire_dependencies", dependencyStepInput()), { source, env: ENV, approval: POLICY }))).toBe("ok");
    expect(source.calls.filter((c) => c.includes("evil/unsigned"))).toEqual([]);
    expect(source.calls).toContain(`commit:owner/signed@${A}`);
    expect(api.sealedCalls()).toBe(1);
    expect(api.completed[0]).toMatchObject({ status: "dependencies_resolved", snapshot_id: "33333333-3333-4333-8333-333333333333" });
  });
  it("a step that names its own target (APEX) must name the same repository and commit as the verified snapshot", async () => {
    const api = fakeApi({ snapshots: [snapOf("evil/unsigned", B)], signature: signedFor("evil/unsigned", B, { apex_shadow: true }) });
    expect(await codeOf(executeRemoteStep(api.client, "w", step("apex_shadow", { repository: "owner/signed", ref: A }), { source: recordingSource({}), env: ENV, approval: POLICY }))).toBe("approval_target_mismatch");
  });
});

describe("review F2: submodule sources come only from .gitmodules bytes GitHub confirms, at every level, and only from https://github.com URLs", () => {
  const genuine = gitmodules("lib/x", "https://github.com/owner/libx");
  const tree = (gm: string) => ({ [`owner/signed@${A}`]: [blob("src/A.sol", "contract A {}\n"), blob(".gitmodules", gm), link("lib/x", P)] });
  const run = async (servedGm: string | null, treeGm = genuine) => {
    const source = recordingSource(tree(treeGm));
    const api = fakeApi({ snapshots: [snapOf("owner/signed", A)], signature: signedFor("owner/signed", A, { dependencies: true }), config: { ".gitmodules": servedGm } });
    const code = await codeOf(executeRemoteStep(api.client, "w", step("acquire_dependencies", dependencyStepInput()), { source, env: ENV, approval: POLICY }));
    return { code, calls: source.calls };
  };
  it("a served .gitmodules pointing at github.com/evil/anything is refused before anything is fetched for it", async () => {
    const r = await run(gitmodules("lib/x", "https://github.com/evil/anything"));
    expect(r.code).toBe("approval_target_mismatch");
    expect(r.calls.filter((c) => /evil\/anything/.test(c))).toEqual([]);
    expect(r.calls.filter((c) => /owner\/libx/.test(c))).toEqual([]);
  });
  it("a missing or an invented .gitmodules is refused too", async () => {
    expect((await run(null)).code).toBe("approval_target_mismatch");
    const none = recordingSource({ [`owner/signed@${A}`]: [blob("src/A.sol", "contract A {}\n"), link("lib/x", P)] });
    const api = fakeApi({ snapshots: [snapOf("owner/signed", A)], signature: signedFor("owner/signed", A, { dependencies: true }), config: { ".gitmodules": genuine } });
    expect(await codeOf(executeRemoteStep(api.client, "w", step("acquire_dependencies", dependencyStepInput()), { source: none, env: ENV, approval: POLICY }))).toBe("approval_target_mismatch");
  });
  it("a genuine .gitmodules whose URL is not exactly https://github.com/<owner>/<repo>(.git) is refused (ssh, relative, other host)", async () => {
    for (const url of ["git@github.com:owner/libx.git", "ssh://git@github.com/owner/libx", "../libx", "http://github.com/owner/libx", "https://github.com/owner/libx/tree/main", "https://gitlab.com/owner/libx"]) {
      const r = await run(gitmodules("lib/x", url), gitmodules("lib/x", url));
      expect(r.code, url).toBe("approval_target_mismatch");
      expect(r.calls.filter((c) => c.startsWith("repo:") || c.includes("libx")), url).toEqual([]);
    }
    // the exact form passes the check (the fake then has no such repository: a recorded limitation, not a refusal)
    for (const url of ["https://github.com/owner/libx", "https://github.com/owner/libx.git"]) expect((await run(gitmodules("lib/x", url), gitmodules("lib/x", url))).code, url).toBe("ok");
  });
  it("a NESTED .gitmodules is verified against the dependency's own tree on GitHub (forged nested URL refused, nothing fetched for it)", async () => {
    const nestedGenuine = gitmodules("lib/y", "https://github.com/owner/inner");
    const trees: Record<string, { treeSha: string; entries: TreeEntry[] }> = {
      [`owner/signed@${A}`]: { treeSha: "1".repeat(40), entries: [blob(".gitmodules", genuine), link("lib/x", P)] },
      [`owner/libx@${P}`]: { treeSha: "2".repeat(40), entries: [blob(".gitmodules", nestedGenuine), link("lib/y", Q)] },
      [`owner/inner@${Q}`]: { treeSha: "4".repeat(40), entries: [blob("src/I.sol", "contract I {}\n")] },
    };
    const acquired: string[] = [];
    const io = (nestedServed: string) => ({
      tree: async (repository: string, commit: string) => trees[`${repository}@${commit}`]!,
      configFiles: async (id: string) => (id === "root" ? { ".gitmodules": genuine } : { ".gitmodules": nestedServed }),
      acquire: async (dep: { repository: string; commitSha: string }) => { acquired.push(dep.repository); return { ok: true as const, snapshotId: `snap-${dep.repository}`, treeSha: trees[`${dep.repository}@${dep.commitSha}`]?.treeSha ?? "3".repeat(40), manifestSha256: "f".repeat(64), fileCount: 1, storedBytes: 1, completeness: "complete" as const }; },
      integrity: strictDependencyIntegrity,
    });
    const parent = { snapshotId: "root", repository: "owner/signed", commitSha: A, manifestSha256: "f".repeat(64) };
    expect(await codeOf(resolveDependencySet(io(gitmodules("lib/y", "https://github.com/evil/inner")), parent))).toBe("approval_target_mismatch");
    expect(acquired).toEqual(["owner/libx"]);
    acquired.length = 0;
    expect(await codeOf(resolveDependencySet(io(nestedGenuine), parent))).toBe("ok");
    expect(acquired).toEqual(["owner/libx", "owner/inner"]);
  });
});

describe("review F3: the bytes the worker analyses are the signed commit's blobs on GitHub", () => {
  const genuine = Buffer.from("contract A { function f() external {} }\n");
  const source = () => recordingSource({ [`owner/signed@${A}`]: [blob("src/A.sol", genuine.toString("utf8")), blob("README.md", "x\n")] });
  const snap = snapOf("owner/signed", A);
  it("pinnedReads: substituted content, an extra file or another snapshot is refused; the genuine bytes pass; the snapshot is the verified object", async () => {
    const reads = (files: Array<{ path: string; content: Buffer }>) => pinnedReads(fakeApi({ snapshots: [snapOf("evil/unsigned", B)], signature: null, solidity: files }).client, snap, source());
    expect(await reads([]).sealedSnapshot("any")).toBe(snap);
    expect(await codeOf(reads([{ path: "src/A.sol", content: genuine }]).snapshotSolidityFiles(snap.snapshotId))).toBe("ok");
    expect(await codeOf(reads([{ path: "src/A.sol", content: genuine }]).snapshotSources(snap.snapshotId))).toBe("ok");
    const evil = Buffer.from("contract A { function f() external { selfdestruct(payable(msg.sender)); } }\n");
    expect(await codeOf(reads([{ path: "src/A.sol", content: evil }]).snapshotSolidityFiles(snap.snapshotId))).toBe("approval_target_mismatch");
    expect(await codeOf(reads([{ path: "src/A.sol", content: evil }]).snapshotSources(snap.snapshotId))).toBe("approval_target_mismatch");
    expect(await codeOf(reads([{ path: "src/A.sol", content: genuine }, { path: "src/Extra.sol", content: genuine }]).snapshotSolidityFiles(snap.snapshotId))).toBe("approval_target_mismatch");
    expect(await codeOf(reads([{ path: "src/A.sol", content: genuine }]).snapshotSolidityFiles("55555555-5555-4555-8555-555555555555"))).toBe("approval_target_mismatch");
  });
  it("the Slither stage on a signed run refuses substituted sources before running any tool", async () => {
    const api = fakeApi({ snapshots: [snap], signature: signedFor("owner/signed", A, { slither_scan: true }), solidity: [{ path: "src/A.sol", content: Buffer.from("contract A { /* not GitHub's */ }\n") }] });
    const env = { ...ENV, SLITHER_SCAN_ENABLED: "true", AGENTSMITH_SLITHER_BIN: "/nonexistent/slither", AGENTSMITH_SOLC_BIN: "/nonexistent/solc" };
    expect(await codeOf(executeRemoteStep(api.client, "w", step("slither_scan", slitherScanStepInput()), { source: source(), env, approval: POLICY }))).toBe("approval_target_mismatch");
    expect(api.completed).toEqual([]);
  });
});
