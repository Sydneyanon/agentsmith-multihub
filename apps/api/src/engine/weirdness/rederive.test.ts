import { describe, expect, it } from "vitest";
import type { DependencyManifest } from "../../acquisition/dependencies.js";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../analysis/solidity/shared-model.js";
import { rederiveSharedModel } from "../../analysis/solidity/pipeline.js";

/**
 * usx-investigation-1 blocker (regression): the real USX shared model is larger than one blob, so it is not stored, and the run HAS a
 * dependency manifest. Weirdness re-derives an unstored model, but refused every run with a manifest, so it abstained on the whole target.
 * It now re-derives with the run's manifest (as re-read) and uses the model only if both hashes equal the recorded ones.
 */
const SNAP = { repository: "acme/vault", commitSha: "a".repeat(40), manifestSha256: "b".repeat(64) };
const SOURCES = [{ path: "src/Vault.sol", text: `pragma solidity ^0.8.20;\nimport {Lib} from "dep/Lib.sol";\ncontract Vault { address public owner; function set(address o) external { owner = o; } }\n` }];
const MANIFEST: DependencyManifest = {
  schema: "agentsmith-dependency-manifest/1", resolver: "agentsmith-dependency-resolver/1", parent: { repository: SNAP.repository, commit_sha: SNAP.commitSha, tree_sha: "c".repeat(40), manifest_sha256: SNAP.manifestSha256 },
  limits: { maxDepth: 2, maxDependencies: 24, maxTotalStoredBytes: 1, maxPackages: 1 },
  dependencies: [{ kind: "git_submodule", path: "lib/dep", depth: 1, parent: { repository: SNAP.repository, commit_sha: SNAP.commitSha, tree_sha: "c".repeat(40), path_in_parent: "lib/dep" }, declared_url: "https://github.com/o/dep", source_url: "https://github.com/o/dep", repository: "o/dep",
    pinned_commit: "d".repeat(40), pin_established_by: "gitlink_in_parent_tree", status: "acquired", reason: null, tree_sha: "e".repeat(40), manifest_sha256: "1".repeat(64), file_count: 1, stored_bytes: 10, completeness: "complete", snapshot_id: "s" }],
  remappings: [{ context: null, prefix: "dep/", target: "lib/dep/src/", declared_in: "remappings.txt", line: 1, resolves_to: { kind: "dependency", path: "lib/dep", status: "acquired" }, available: true }],
  packages: [], limitations: [], digest: "9".repeat(64),
};
const DEPS = { manifest: MANIFEST, files: { "lib/dep": ["src/Lib.sol"] } };
const recordedWith = (deps: typeof DEPS | null) => {
  const pm = buildProtocolModel(SOURCES); const sm = buildSharedModel(SOURCES, pm, { snapshot: { repository: SNAP.repository, commit_sha: SNAP.commitSha, manifest_sha256: SNAP.manifestSha256 }, dependencies: deps });
  return { sha: sm.sha256, base: pm.sha256, dep: deps ? deps.manifest.digest : null };
};

describe("Weirdness: re-deriving a shared model that was too large to store", () => {
  it("a run WITH a dependency manifest: re-derived with that manifest, used when both hashes match", () => {
    const r = rederiveSharedModel(SOURCES, SNAP, recordedWith(DEPS), DEPS);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.read.sha256).toBe(recordedWith(DEPS).sha); expect(r.record).toMatchObject({ read: "re_derived" }); expect(String(r.record["verified"])).toContain(MANIFEST.digest);
    // the import resolved through the dependency, as the analysis step resolved it
    const ext = r.read.doc.sections.external_dependencies; expect(ext.status).toBe("computed");
    if (ext.status === "computed") expect(ext.imports.find((i) => i.path === "dep/Lib.sol")).toMatchObject({ resolution: "dependency", dependency: "lib/dep" });
  });
  it("a run without a manifest still re-derives without one", () => { expect(rederiveSharedModel(SOURCES, SNAP, recordedWith(null), null).ok).toBe(true); });
  it("refuses when the re-read manifest is not the recorded one, or is missing, or when the hashes differ", () => {
    expect(rederiveSharedModel(SOURCES, SNAP, recordedWith(DEPS), null)).toMatchObject({ ok: false });
    expect(rederiveSharedModel(SOURCES, SNAP, recordedWith(DEPS), { ...DEPS, manifest: { ...MANIFEST, digest: "8".repeat(64) } })).toMatchObject({ ok: false });
    expect(rederiveSharedModel(SOURCES, SNAP, recordedWith(null), DEPS)).toMatchObject({ ok: false });
    // same manifest digest, different file lists: the model differs, so the recorded hash is not reproduced
    expect(rederiveSharedModel(SOURCES, SNAP, recordedWith(DEPS), { ...DEPS, files: { "lib/dep": ["src/Else.sol"] } })).toMatchObject({ ok: false });
  });
});
