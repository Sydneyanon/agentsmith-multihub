import { createHash } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { acquireRepository } from "../../acquisition/acquire.js";
import { DEFAULT_DEPENDENCY_LIMITS, resolveDependencySet, usableRemappings } from "../../acquisition/dependencies.js";
import { DEFAULT_LIMITS } from "../../acquisition/limits.js";
import { FakeSource } from "../../acquisition/testing/fake-source.js";
import { buildGitFixture, type GitFixture } from "../../acquisition/testing/git-fixture.js";
import { MemoryStore } from "../../acquisition/testing/memory-store.js";
import { compileTarget } from "../../engine/reproduction/run-template.js";
import "../../engine/tools/tool-host/register.js";
import { verifiedTools } from "../../engine/tools/tools-image.js";
import { readBundleDir } from "./validate.js";

/**
 * Plan S0 (c) / prereg §2.5: "EX01 ... proven through acquisition and compile at 88031fc". The acquisition and compile code of this tree
 * is byte-identical to 88031fc (`git diff 88031fc -- apps/api/src/acquisition apps/api/src/engine/reproduction apps/api/src/engine/tools
 * deploy/tools apps/api/src/research-state.ts apps/api/src/effects.ts apps/api/src/engine/capabilities.ts` is empty; recorded in the
 * report), so this runs THAT code:
 *   1. acquireRepository (plan, archive streaming, tree verification by git object id, blob storage, sealing) with its DEFAULT limits,
 *      as its acquisition step calls it (no limit overrides), on a real local git repository of each EX01 instance (FakeSource: the real
 *      `git archive` bytes and `git ls-tree` listing in place of GitHub; MemoryStore in place of PostgreSQL);
 *   2. resolveDependencySet (C3: 24 dependencies, depth 2, remappings) over the stored configuration files;
 *   3. compileTarget (the stage-4 compile context: the pinned solc its pragma selects, usableRemappings) for every concrete contract,
 *      from the files the acquisition stored, in the no-network sandbox.
 * NOT exercised: GitHubSource over the network, the PostgreSQL store, the worker steps and their database reads (compileContextOfRun),
 * Slither, structural analysis and the template authoring/runs (prereg §3.1 arm B as a whole).
 */
const EX01 = join(__dirname, "../../../../../docs/research-runs/usx-vertical-slice/author-kit/EX01");
const OUT = join(__dirname, "../../../../../docs/research-runs/usx-vertical-slice/author-kit/EX01-BASELINE-PROOF.json");
const ROOT = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image");
const image = existsSync(ROOT) ? verifiedTools({ AGENTSMITH_TOOLS_ROOT: ROOT }) : ({ ok: false, reason: `no tools image at ${ROOT}` } as const);
const canRun = image.ok && process.getuid?.() === 0;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const TARGETS = [["src/AccessRegistry.sol", "AccessRegistry"], ["src/Config.sol", "Config"], ["src/Ledger.sol", "Ledger"], ["src/EtherBank.sol", "EtherBank"], ["script/Deploy.sol", "Deploy"]] as const;
const fixtures: GitFixture[] = []; const record: Record<string, unknown> = {};
afterAll(() => { for (const f of fixtures) f.cleanup(); });

describe.skipIf(!canRun)("EX01 through the acquisition and compile code of 88031fc", () => {
  for (const id of ["P01", "P02"]) {
    it(`${id}: acquired completely with the default limits, no dependency limitation, every contract compiled by compileTarget`, async () => {
      const img = image.ok ? image : (undefined as never);
      const all = readBundleDir(EX01).files; const pre = `cases/${id}/`;
      const files = [...all].filter(([p]) => p.startsWith(pre)).map(([p, c]) => ({ path: p.slice(pre.length), content: c }));
      const fx = buildGitFixture(files.map((f) => ({ path: f.path, content: f.content })), { owner: "usx-vs", repo: `ex01-${id.toLowerCase()}` }); fixtures.push(fx);
      const store = new MemoryStore();
      const res = await acquireRepository({ store, source: new FakeSource(fx), now: () => new Date("2026-01-01T00:00:00Z") }, { stepId: "s", workerId: "w" }, { repository: `usx-vs/ex01-${id.toLowerCase()}` });
      expect(res.completeness).toBe("complete"); expect(res.skipped).toEqual({}); expect(res.storedFiles).toBe(files.length); expect(res.fileCount).toBe(files.length);
      const rows = store.rows.get(res.snapshotId)!;
      const stored = rows.map((r) => ({ path: r.path, content: store.blobs.get((r as { blobSha256: string }).blobSha256)! }));
      for (const f of files) expect(stored.find((x) => x.path === f.path)?.content.equals(f.content), f.path).toBe(true);
      const cfg = (p: string) => stored.find((x) => x.path === p)?.content.toString("utf8") ?? null;
      const manifest = await resolveDependencySet({ tree: async () => ({ treeSha: fx.treeSha, entries: fx.treeEntries }), configFiles: async () => ({ ".gitmodules": cfg(".gitmodules"), "remappings.txt": cfg("remappings.txt"), "foundry.toml": cfg("foundry.toml"), "package.json": cfg("package.json"), "package-lock.json": cfg("package-lock.json") }),
        acquire: async () => { throw new Error("EX01 has no submodules"); } }, { snapshotId: res.snapshotId, repository: res.repository, commitSha: res.commitSha, manifestSha256: res.manifestSha256 });
      expect(manifest.limitations).toEqual([]); expect(manifest.dependencies).toEqual([]);
      const sol = stored.filter((x) => x.path.endsWith(".sol")).sort((a, b) => (a.path < b.path ? -1 : 1)); // as steps.ts solFiles: every .sol of the snapshot
      const compiled: Array<Record<string, unknown>> = [];
      for (const [path, contract] of TARGETS) {
        const c = await compileTarget({ files: sol, path, contract, image: img, context: { dependencyFiles: [], remappings: usableRemappings(manifest) } });
        expect(c.ok, `${path}:${contract} ${c.ok ? "" : c.failure.detail}`).toBe(true);
        if (c.ok) compiled.push({ path, contract, solc: c.solc, solc_sha256: c.solcSha256, source_sha256: c.sourceSha256, bytecode_sha256: sha(Buffer.from(c.bytecode, "hex")), abi_entries: c.abi.length, failed_attempts: c.failedAttempts });
      }
      record[id] = { files: files.length, acquisition: { completeness: res.completeness, stored_files: res.storedFiles, stored_bytes: res.storedBytes, skipped: res.skipped, manifest_sha256: res.manifestSha256, commit_sha: res.commitSha, tree_sha: res.treeSha },
        limits_used: { maxFileBytes: DEFAULT_LIMITS.maxFileBytes, maxDependencies: DEFAULT_DEPENDENCY_LIMITS.maxDependencies, maxDepth: DEFAULT_DEPENDENCY_LIMITS.maxDepth }, dependency_manifest_digest: manifest.digest, remappings: usableRemappings(manifest), compiled };
    }, 300_000);
  }
  afterAll(() => {
    if (Object.keys(record).length !== 2) return;
    const doc = { schema: "agentsmith-usx-vs-ex01-baseline-proof/1", baseline: "88031fc", what: "EX01 cases/P01 and cases/P02 through acquireRepository (default limits; FakeSource on a real local git repository; MemoryStore), resolveDependencySet and compileTarget, from the stored files, in the sandbox, with the pinned tools",
      not_exercised: ["GitHubSource over the network", "the PostgreSQL ResearchStore", "the acquisition and dependency worker steps", "compileContextOfRun (database read)", "Slither", "structural analysis", "template authoring and runs"],
      tools: image.ok ? image.manifest.filter((m) => m.name === "solc" || m.name === "forge").map((m) => ({ name: m.name, version: m.version, sha256: m.sha256 })) : [], instances: record };
    writeFileSync(OUT, JSON.stringify(doc, null, 2) + "\n");
  });
});
