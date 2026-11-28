import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEPENDENCY_STEP_KEY } from "../acquisition/dependencies.js";
import { dependencyManifestOfRun } from "../acquisition/dependency-step.js";
import { GitHubSource } from "../acquisition/github-source.js";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRun } from "../acquisition/step.js";
import { buildGitFixture, type GitFixture } from "../acquisition/testing/git-fixture.js";
import { startLoopbackGitHub, type LoopbackGitHub } from "../acquisition/testing/loopback-github.js";
import { buildDossier } from "../analysis/solidity/pipeline.js";
import { ResearchStore } from "../research-state.js";
import { driveRun, stepsOf } from "./c1c3-demo.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * C3 AUDIT of the acquisition path, end to end on fixtures only: real git repositories (real commit, tree and blob ids) served by a
 * LOOPBACK stand-in to the PRODUCTION GitHubSource, a real database, the direct worker. Nothing is fetched from the network. Every
 * request the stage makes is recorded by the stand-in and checked: only pinned commits of repositories the parent tree pins, never a
 * branch, never an unpinned or disallowed submodule.
 */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const GH_TOKEN = "github_pat_" + "11DEPAUDIT0" + "d".repeat(71); // shape only: the GitHub here is a loopback stand-in
const SOL = (name: string, imports: string[] = []) => `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n${imports.map((i) => `import "${i}";\n`).join("")}contract ${name} { uint256 public n; function set(uint256 v) external { n = v; } }\n`;
const PIN = { ghost: "4".repeat(40), gitlab: "3".repeat(40) };

describe.skipIf(skipIntegration)("C3 audit: dependency acquisition against a loopback GitHub (fixtures only)", () => {
  let db: TestDatabase; let gh: LoopbackGitHub; let source: GitHubSource; const fixtures: GitFixture[] = [];
  let okLib: GitFixture; let other: GitFixture;
  const fx = (files: Parameters<typeof buildGitFixture>[0], owner: string, repo: string) => { const f = buildGitFixture(files, { owner, repo }); fixtures.push(f); return f; };
  const parentFiles = (extraModules: Array<[string, string, string | null]> = []) => {
    const mods: Array<[string, string, string | null]> = [["lib/ok", "https://github.com/audit-labs/ok-lib", okLib.commitSha], ["lib/ghost", "https://github.com/audit-labs/ghost-lib.git", PIN.ghost],
      ["lib/gitlab", "https://gitlab.com/audit-labs/elsewhere.git", PIN.gitlab], ["lib/unpinned", "https://github.com/audit-labs/unpinned-lib", null], ...extraModules];
    return [
      { path: "src/App.sol", content: SOL("App", ["ok/Ok.sol"]) }, { path: "remappings.txt", content: "ok/=lib/ok/src/\n" },
      { path: ".gitmodules", content: mods.map(([path, url]) => `[submodule "${path}"]\n\tpath = ${path}\n\turl = ${url}\n`).join("") },
      ...mods.filter(([, , pin]) => pin).map(([path, , pin]) => ({ path, submodule: pin! })),
    ];
  };
  beforeAll(async () => {
    db = await migratedTestDatabase(); gh = await startLoopbackGitHub();
    source = new GitHubSource({ token: GH_TOKEN, testOrigins: { api: gh.origin, archive: [gh.origin] }, requestTimeoutMs: 10_000 });
    okLib = fx([{ path: "src/Ok.sol", content: SOL("Ok") }, { path: "README.md", content: "# ok-lib (self-authored fixture)\n" }], "audit-labs", "ok-lib");
    other = fx([{ path: "src/Other.sol", content: SOL("Other") }], "audit-labs", "other-lib");
    gh.add(okLib); gh.add(other);
    // a repository that EXISTS for the unpinned submodule, with a default branch: if anything ever resolved a branch head, it would be fetched
    gh.add(fx([{ path: "src/Floating.sol", content: SOL("Floating") }], "audit-labs", "unpinned-lib"));
  });
  afterAll(async () => { await gh?.close(); for (const f of fixtures) f.cleanup(); await db?.drop(); });
  const runOn = (parent: GitFixture, options: { dependencies?: boolean } = { dependencies: true }) => createRepositoryResearchRun(db.pool, { repository: `${parent.owner}/${parent.repo}`, ref: parent.commitSha }, "dep-audit", { structuralAnalysis: true, ...(options.dependencies ? { dependencies: true } : {}) });
  const snapshotState = async (snapshotId: string) => (await db.ownerPool.query<{ manifest_sha256: string; file_count: number; sealed: boolean; files: number; ok: boolean }>(
    `SELECT s.manifest_sha256, s.file_count, s.sealed_at IS NOT NULL AS sealed, (SELECT count(*)::int FROM repo_snapshot_files f WHERE f.snapshot_id = s.id) AS files, (verify_repo_snapshot(s.id)->>'ok')::boolean AS ok FROM repo_snapshots s WHERE s.id = $1`, [snapshotId])).rows[0]!;

  it("only pinned commits of pinned repositories are requested; failed, missing, disallowed and unpinned dependencies are each recorded; the analysed snapshot is unchanged", async () => {
    const parent = fx(parentFiles(), "audit-labs", "app"); gh.add(parent);
    const { runId } = await runOn(parent);
    const worker = "dep-audit-worker";
    // stop after acquisition to record the sealed parent, then let the dependency stage and the rest run
    const before = gh.hits.length;
    const steps = await driveRun(db, runId, source, null, worker);
    expect(steps.map((s) => [s.step_key, s.status])).toEqual([[ACQUIRE_STEP_KEY, "succeeded"], [DEPENDENCY_STEP_KEY, "succeeded"], ["analyze_structure", "succeeded"], ["challenge_leads", "succeeded"], ["build_dossier", "succeeded"]]);
    const snapshotId = String(steps[0]!.output!["snapshot_id"]);

    // --- what was requested, in full ---------------------------------------------------------------------------------------------
    const hits = gh.hits.slice(before).map((h) => h.url);
    const repoOf = (url: string) => /^\/repos\/([^/]+\/[^/?]+)/.exec(url)?.[1] ?? "?";
    expect([...new Set(hits.map(repoOf))].sort()).toEqual(["audit-labs/app", "audit-labs/ghost-lib", "audit-labs/ok-lib"]); // never unpinned-lib (it exists and has a default branch), never the other host
    const allowed = new Set([parent.commitSha, okLib.commitSha, PIN.ghost]);
    const commits = hits.map((u) => /\/commits\/([^/?]+)$/.exec(u)?.[1]).filter((x): x is string => !!x);
    expect(commits.length).toBeGreaterThan(0);
    for (const c of commits) { expect(c).toMatch(/^[0-9a-f]{40}$/); expect(allowed.has(c), c).toBe(true); } // no branch, tag or HEAD was ever resolved
    for (const u of hits) expect(u).not.toMatch(/\/(branches|git\/refs|git\/ref|tags|contents)\b|\/commits\/(main|master|HEAD)\b/);
    for (const t of hits.map((u) => /\/tarball\/([^/?]+)$/.exec(u)?.[1]).filter((x): x is string => !!x)) expect([parent.commitSha, okLib.commitSha]).toContain(t);

    // --- what was recorded -------------------------------------------------------------------------------------------------------
    const m = (await dependencyManifestOfRun(db.ownerPool, runId)).manifest!; // re-checked against its digest on read
    expect(Object.fromEntries(m.dependencies.map((d) => [d.path, d.status]))).toEqual({ "lib/ghost": "unavailable", "lib/gitlab": "disallowed_host", "lib/ok": "acquired", "lib/unpinned": "unpinned" });
    const ok = m.dependencies.find((d) => d.path === "lib/ok")!;
    expect(ok).toMatchObject({ pinned_commit: okLib.commitSha, pin_established_by: "gitlink_in_parent_tree", repository: "audit-labs/ok-lib", tree_sha: okLib.treeSha, completeness: "complete",
      parent: { repository: "audit-labs/app", commit_sha: parent.commitSha, tree_sha: parent.treeSha, path_in_parent: "lib/ok" } });
    expect(m.limitations.map((l) => [l.code, l.subject, l.established_by]).sort()).toEqual([["disallowed_host", "lib/gitlab", "resolver"], ["unavailable", "lib/ghost", "acquisition"], ["unpinned", "lib/unpinned", "resolver"]]);
    for (const l of m.limitations) expect(l.reason.length).toBeGreaterThan(20);
    expect(m.dependencies.find((d) => d.path === "lib/ghost")).toMatchObject({ pinned_commit: PIN.ghost, snapshot_id: null, tree_sha: null });

    // --- the acquired content is the pinned commit's, verified against its git objects -----------------------------------------------
    const dep = (await db.ownerPool.query<{ repository: string; commit_sha: string; sealed: boolean; ref_name: string | null; report: { dependency_of: Record<string, unknown>; source: { tree_sha: string } } }>(
      "SELECT repository, commit_sha, sealed_at IS NOT NULL AS sealed, ref_name, acquisition_report AS report FROM repo_snapshots WHERE id = $1", [ok.snapshot_id])).rows[0]!;
    expect(dep).toMatchObject({ repository: "audit-labs/ok-lib", commit_sha: okLib.commitSha, sealed: true, ref_name: okLib.commitSha }); // its "ref" IS the commit
    expect(dep.report.dependency_of).toMatchObject({ root_repository: "audit-labs/app", root_commit_sha: parent.commitSha, parent_repository: "audit-labs/app", parent_commit_sha: parent.commitSha, parent_tree_sha: parent.treeSha,
      path: "lib/ok", path_in_parent: "lib/ok", pinned_commit: okLib.commitSha, pin_established_by: "gitlink_in_parent_tree", source_url: "https://github.com/audit-labs/ok-lib", depth: 1 });
    expect(dep.report.source.tree_sha).toBe(okLib.treeSha);
    const files = (await db.ownerPool.query<{ path: string; git_blob_sha: string; blob_sha256: string }>("SELECT path, git_blob_sha, blob_sha256 FROM repo_snapshot_files WHERE snapshot_id = $1 AND blob_sha256 IS NOT NULL ORDER BY path", [ok.snapshot_id])).rows;
    const tree = new Map(okLib.treeEntries.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
    expect(files.map((f) => f.path)).toEqual([...tree.keys()].sort());
    for (const f of files) { expect(f.git_blob_sha).toBe(tree.get(f.path)); expect(f.blob_sha256).toMatch(/^[0-9a-f]{64}$/); } // each stored file IS the git object the pinned tree names
    expect((await snapshotState(ok.snapshot_id!)).ok).toBe(true);
    // exactly the snapshots that were pinned, allowed and served exist in the run: the parent and lib/ok
    expect((await db.ownerPool.query("SELECT repository FROM repo_snapshots WHERE workflow_run_id = $1 ORDER BY repository", [runId])).rows.map((r) => r.repository)).toEqual(["audit-labs/app", "audit-labs/ok-lib"]);

    // --- the sealed analysed snapshot was never altered ------------------------------------------------------------------------------
    const parentState = await snapshotState(snapshotId);
    expect(parentState).toMatchObject({ sealed: true, ok: true, manifest_sha256: steps[0]!.output!["manifest_sha256"], file_count: steps[0]!.output!["file_count"] });
    expect(parentState.files).toBe(parentState.file_count);
    const subRows = (await db.ownerPool.query("SELECT path, skip_reason, blob_sha256 FROM repo_snapshot_files WHERE snapshot_id = $1 AND path LIKE 'lib/%' ORDER BY path", [snapshotId])).rows;
    expect(subRows).toEqual(["lib/ghost", "lib/gitlab", "lib/ok"].map((path) => ({ path, skip_reason: "submodule", blob_sha256: null }))); // gitlinks stay recorded skips; no dependency file was added
    expect((await db.ownerPool.query("SELECT count(*)::int AS n FROM hypotheses WHERE workflow_run_id = $1 AND snapshot_id <> $2", [runId, snapshotId])).rows[0].n).toBe(0);

    // --- and the dossier says the analysis is partial, with each dependency's reason ----------------------------------------------------
    const d = await buildDossier(db.ownerPool, new ResearchStore(db.ownerPool), snapshotId);
    expect(d.coverage.status).toBe("partial");
    expect(d.coverage.dependencies).toMatchObject({ status: "partial", manifest_digest: m.digest, unresolved_by_reason: { disallowed_host: 1, unavailable: 1, unpinned: 1 } });
    expect(d.coverage.dependencies.resolved).toEqual([expect.objectContaining({ name: "lib/ok", pinned_commit: okLib.commitSha })]);
    expect(d.coverage.imports).toMatchObject({ total: 1, from_dependencies: 1, unresolved: [] });
  });

  it("a source that serves other content for a pinned commit: nothing of it is sealed or recorded as acquired; the stage fails closed and the parent is untouched", async () => {
    // lib/tampered is pinned at ok-lib's commit, but the repository it names answers that commit with ANOTHER repository's archive
    const tampered: GitFixture = { ...okLib, owner: "audit-labs", repo: "tampered-lib", tarGz: other.tarGz, tarball: other.tarball }; gh.add(tampered);
    const parent = fx(parentFiles([["lib/tampered", "https://github.com/audit-labs/tampered-lib", okLib.commitSha]]).map((f) => (f.path === "src/App.sol" ? { path: "src/App.sol", content: SOL("AppTwo", ["ok/Ok.sol"]) } : f)), "audit-labs", "app-two"); gh.add(parent);
    const { runId } = await runOn(parent);
    await expect(driveRun(db, runId, source, null, "dep-audit-worker-2")).rejects.toThrow(/commit_mismatch: the archive was made from a different commit than the one resolved/);
    const steps = await stepsOf(db, runId);
    expect(steps.find((s) => s.step_key === DEPENDENCY_STEP_KEY)!.status).not.toBe("succeeded");
    expect((await dependencyManifestOfRun(db.ownerPool, runId))).toMatchObject({ exists: true, manifest: null }); // no manifest: nothing claims the set was resolved
    const snaps = (await db.ownerPool.query<{ repository: string; sealed: boolean }>("SELECT repository, sealed_at IS NOT NULL AS sealed FROM repo_snapshots WHERE workflow_run_id = $1 ORDER BY repository", [runId])).rows;
    expect(snaps.find((s) => s.repository === "audit-labs/tampered-lib")).toBeUndefined(); // the mismatch is found before any database write for it
    const parentId = String(steps[0]!.output!["snapshot_id"]);
    expect(await snapshotState(parentId)).toMatchObject({ sealed: true, ok: true, manifest_sha256: steps[0]!.output!["manifest_sha256"] });
    // a dossier built now cannot call the dependencies resolved: the stage exists and has no manifest
    const d = await buildDossier(db.ownerPool, new ResearchStore(db.ownerPool), parentId);
    expect(d.coverage.status).not.toBe("complete");
  });

  it("without the request nothing is fetched: a run created without `dependencies` has no dependency stage and asks the source only for the parent", async () => {
    const parent = fx(parentFiles().map((f) => (f.path === "src/App.sol" ? { path: "src/App.sol", content: SOL("AppThree", ["ok/Ok.sol"]) } : f)), "audit-labs", "app-three"); gh.add(parent);
    const { runId } = await runOn(parent, {});
    const before = gh.hits.length;
    const steps = await driveRun(db, runId, source, null, "dep-audit-worker-3");
    expect(steps.map((s) => s.step_key)).toEqual([ACQUIRE_STEP_KEY, "analyze_structure", "challenge_leads", "build_dossier"]);
    expect([...new Set(gh.hits.slice(before).map((h) => /^\/repos\/([^/]+\/[^/?]+)/.exec(h.url)?.[1]))]).toEqual(["audit-labs/app-three"]);
    expect((await db.ownerPool.query("SELECT count(*)::int AS n FROM repo_snapshots WHERE workflow_run_id = $1", [runId])).rows[0].n).toBe(1);
    expect(await dependencyManifestOfRun(db.ownerPool, runId)).toEqual({ exists: false, manifest: null, derived_by: null });
    // the import of the missing dependency is still an unresolved import: the dossier is PARTIAL and says dependencies were not requested
    const d = await buildDossier(db.ownerPool, new ResearchStore(db.ownerPool), String(steps[0]!.output!["snapshot_id"]));
    expect(d.coverage).toMatchObject({ status: "partial", dependencies: { status: "not_requested" } });
    expect(d.coverage.imports.unresolved).toEqual([expect.objectContaining({ import: "ok/Ok.sol", reason: expect.stringMatching(/dependency acquisition was not requested/) })]);
  });
});
