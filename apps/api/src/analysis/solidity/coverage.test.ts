import { describe, expect, it } from "vitest";
import { resolveDependencySet, type ConfigFiles, type DependencyIo, type DependencyManifest } from "../../acquisition/dependencies.js";
import type { TreeEntry } from "../../acquisition/github-source.js";
import { COVERAGE_SCHEMA, deriveCoverage, renderCoverageMarkdown, type AnalysisCoverage, type CoverageInputs } from "./coverage.js";
import { computeStructuralAnalysis } from "./pipeline.js";
import type { ProtocolModel } from "./protocol-model.js";
import type { SharedProtocolModel } from "./shared-model.js";

/**
 * Dossier coverage on five self-authored test projects, through the REAL resolver, the REAL analysis and the REAL coverage derivation
 * (no database: `deriveCoverage` is a pure function of the records the dossier builder reads). The defect this covers: version 1 said
 * `complete` whenever the parser reported no problem, even with unresolved imports.
 */
const sha = (c: string) => c.repeat(40);
const blob = (path: string): TreeEntry => ({ path, mode: "100644", type: "blob", sha: sha("b"), size: 1 });
const link = (path: string, commit: string): TreeEntry => ({ path, mode: "160000", type: "commit", sha: commit });
const LIB = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\nlibrary MathLib { function half(uint256 x) internal pure returns (uint256) { return x / 2; } }\n";
const app = (imports: string[], body = "function f(uint256 x) external pure returns (uint256) { return x; }") =>
  `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n${imports.map((i) => `import "${i}";`).join("\n")}\ncontract App {\n    uint256 public total;\n    ${body}\n}\n`;

type Project = { sources: Array<{ path: string; text: string }>; gitmodules?: string; gitlinks?: Array<[string, string]>; remappings?: string; packageJson?: string; lock?: string;
  /** repository -> the files its pinned commit holds; a repository that is absent here is not served (unavailable) */ served?: Record<string, string[]>; dependencyStage?: boolean };

async function coverageOf(p: Project): Promise<{ coverage: AnalysisCoverage; manifest: DependencyManifest | null }> {
  let deps: { manifest: DependencyManifest; files: Record<string, string[]> } | null = null;
  if (p.dependencyStage !== false) {
    const config: ConfigFiles = { ".gitmodules": p.gitmodules ?? null, "remappings.txt": p.remappings ?? null, "package.json": p.packageJson ?? null, "package-lock.json": p.lock ?? null };
    const files: Record<string, string[]> = {};
    const io: DependencyIo = {
      tree: async (repository, commitSha) => repository === "acme/app"
        ? { treeSha: sha("e"), entries: [...p.sources.map((s) => blob(s.path)), ...(p.gitlinks ?? []).map(([path, c]) => link(path, c))] }
        : { treeSha: `${commitSha.slice(0, 39)}t`, entries: (p.served?.[repository] ?? []).map(blob) },
      configFiles: async (id) => (id === "parent" ? config : {}),
      acquire: async (dep) => {
        const held = p.served?.[dep.repository];
        if (!held) return { ok: false, code: "unavailable", reason: `repository_not_found: ${dep.repository} is not served` };
        files[dep.path] = held;
        return { ok: true, snapshotId: `snap:${dep.repository}`, treeSha: `${dep.commitSha.slice(0, 39)}t`, manifestSha256: "e".repeat(64), fileCount: held.length, storedBytes: 100, completeness: "complete" };
      },
    };
    deps = { manifest: await resolveDependencySet(io, { snapshotId: "parent", repository: "acme/app", commitSha: sha("a"), manifestSha256: "f".repeat(64) }), files };
  }
  const a = computeStructuralAnalysis(p.sources, { snapshot: { repository: "acme/app", commit_sha: sha("a"), manifest_sha256: "f".repeat(64) }, dependencies: deps });
  const base = JSON.parse(a.protocolModel.json) as ProtocolModel; const shared = JSON.parse(a.sharedModel!.json) as SharedProtocolModel;
  const ext = shared.sections.external_dependencies; if (ext.status !== "computed") throw new Error("the fixture's shared model has no import facts");
  const coverage = deriveCoverage({
    files: p.sources.map((s) => ({ path: s.path, stored: true, skip_reason: null })), analysis: { problems: a.problems, contracts: a.contracts, functions: a.functions },
    model: { sha256: a.protocolModel.sha256, inputs: base.inputs.map((i) => i.file), unknowns: base.unknowns },
    imports: { facts: ext.imports, provenance: "import facts of the shared protocol model the analysis step recorded (read by hash; shared_model.sha256)" }, dependencies: deps?.manifest ?? null,
  });
  return { coverage, manifest: deps?.manifest ?? null };
}
const GM = (...mods: Array<[string, string]>) => mods.map(([path, url]) => `[submodule "${path}"]\n\tpath = ${path}\n\turl = ${url}\n`).join("");
const codes = (c: AnalysisCoverage) => c.partial_because.map((p) => p.code);

describe("dossier coverage (agentsmith-analysis-coverage/2): partial analysis is never reported as complete", () => {
  const allAvailable: Project = {
    sources: [{ path: "src/App.sol", text: app(["mathlib/MathLib.sol", "./Local.sol"]) }, { path: "src/Local.sol", text: LIB.replace("MathLib", "Local") }],
    gitmodules: GM(["lib/mathlib", "https://github.com/acme/mathlib"]), gitlinks: [["lib/mathlib", sha("1")]], remappings: "mathlib/=lib/mathlib/src/\n", served: { "acme/mathlib": ["src/MathLib.sol"] },
  };

  it("project 1, every dependency available: COMPLETE, with what was discovered, analysed and resolved, and where each number comes from", async () => {
    const { coverage: c, manifest } = await coverageOf(allAvailable);
    expect(c.schema).toBe(COVERAGE_SCHEMA);
    expect(c.status).toBe("complete"); expect(c.partial_because).toEqual([]); expect(c.problems).toEqual([]);
    expect(c.sources).toMatchObject({ discovered: 2, analysed: 2, not_analysed: [] });
    expect(c.imports).toMatchObject({ status: "computed", total: 2, in_snapshot: 1, from_dependencies: 1, unresolved: [] });
    expect(c.imports.provenance).toMatch(/shared protocol model the analysis step recorded \(read by hash/);
    // no run-specific hash inside the coverage texts: the same analysed content gives the same coverage whichever run produced it
    for (const text of [c.sources.provenance, c.imports.provenance, c.dependencies.provenance, c.unsupported_features.provenance, ...c.dependencies.resolved.map((d) => d.provenance)]) expect(text).not.toMatch(/[0-9a-f]{40}/);
    expect(c.dependencies.status).toBe("resolved"); expect(c.dependencies.manifest_digest).toBe(manifest!.digest); expect(c.dependencies.unresolved).toEqual([]);
    expect(c.dependencies.resolved).toEqual([{ name: "lib/mathlib", kind: "git_submodule", parent: `acme/app@${sha("a")}`, pinned_commit: sha("1"), version: null, content_identity: expect.stringMatching(/^tree [0-9a-t]{40}, file manifest e{64}$/),
      provenance: expect.stringMatching(/pinned by the gitlink of the parent tree; acquired at exactly that commit/) }]);
    expect(c.unsupported_features).toMatchObject({ status: "computed", total: 0, by_feature: {} });
  });

  it("project 2, one dependency missing: PARTIAL; the dependency and every import behind it are named with the reason", async () => {
    const { coverage: c } = await coverageOf({ ...allAvailable, served: {} });
    expect(c.status).toBe("partial"); expect(codes(c)).toEqual(["unresolved_import", "dependency_unresolved"]);
    expect(c.problems).toEqual([]); // the parser had no problem: version 1 called this COMPLETE
    expect(c.dependencies).toMatchObject({ status: "partial", resolved: [], unresolved_by_reason: { unavailable: 1 } });
    expect(c.dependencies.unresolved[0]).toMatchObject({ name: "lib/mathlib", kind: "git_submodule", pinned_commit: sha("1"), reason_code: "unavailable", reason: expect.stringMatching(/acme\/mathlib is not served/), imported_by_analysed_sources: 1 });
    expect(c.imports.unresolved).toEqual([{ file: "src/App.sol", line: 3, import: "mathlib/MathLib.sol", dependency: "lib/mathlib", reason: expect.stringMatching(/^dependency lib\/mathlib is unavailable/) }]);
    expect(c.sources).toMatchObject({ discovered: 2, analysed: 2 }); // the snapshot's own files were all read; what is missing is listed, not hidden
  });

  it("project 3, one dependency unpinned (declared, no gitlink): PARTIAL, reason `unpinned`; nothing was fetched for it", async () => {
    const { coverage: c } = await coverageOf({ ...allAvailable, gitlinks: [] });
    expect(c.status).toBe("partial"); expect(c.dependencies.unresolved_by_reason).toEqual({ unpinned: 1 });
    expect(c.dependencies.unresolved[0]).toMatchObject({ name: "lib/mathlib", pinned_commit: null, reason_code: "unpinned", reason: expect.stringMatching(/no gitlink.*a branch head is never fetched/) });
    expect(c.dependencies.resolved).toEqual([]);
    // an unpinned package is the same kind of gap: package.json declares it, no lockfile pins it
    const pkg = (await coverageOf({ sources: [{ path: "src/App.sol", text: app(["@oz/contracts/token/ERC20.sol"]) }], packageJson: JSON.stringify({ dependencies: { "@oz/contracts": "^5.0.0" } }) })).coverage;
    expect(pkg.status).toBe("partial"); expect(pkg.dependencies.unresolved_by_reason).toEqual({ package_unpinned: 1 });
    expect(pkg.dependencies.unresolved[0]).toMatchObject({ name: "@oz/contracts", kind: "package", version: null, imported_by_analysed_sources: 1 });
    expect(pkg.imports.unresolved[0]!.reason).toMatch(/package @oz\/contracts is unavailable/);
  });

  it("project 4, one unsupported feature (inline assembly): PARTIAL, with the feature, its file:line and the model it was read from", async () => {
    const { coverage: c } = await coverageOf({ sources: [{ path: "src/App.sol", text: app([], "function f() external view returns (uint256 s) {\n        assembly { s := sload(0) }\n    }") }] });
    expect(c.status).toBe("partial"); expect(codes(c)).toEqual(["unsupported_feature"]);
    expect(c.unsupported_features.by_feature).toEqual({ "inline-assembly": 1 });
    expect(c.unsupported_features.items).toEqual([{ feature: "inline-assembly", at: "src/App.sol:7", reason: "inline assembly is not analysed" }]);
    expect(c.unsupported_features.provenance).toMatch(/not-modelled list of the stored protocol model/);
    expect(c.imports.unresolved).toEqual([]); expect(c.dependencies.status).toBe("resolved");
  });

  it("project 5, several at once: every gap is listed under its own heading, none hides another", async () => {
    const { coverage: c } = await coverageOf({
      sources: [{ path: "src/App.sol", text: app(["mathlib/MathLib.sol", "ghost/Ghost.sol", "floating/F.sol", "@oz/contracts/X.sol", "./Absent.sol"], "function f() external view returns (uint256 s) {\n        assembly { s := sload(0) }\n    }") },
        { path: "src/Broken.sol", text: "contract Broken { function f( external {" }],
      gitmodules: GM(["lib/mathlib", "https://github.com/acme/mathlib"], ["lib/ghost", "https://github.com/acme/ghost"], ["lib/floating", "https://github.com/acme/floating"], ["lib/elsewhere", "https://gitlab.com/acme/elsewhere"]),
      gitlinks: [["lib/mathlib", sha("1")], ["lib/ghost", sha("2")], ["lib/elsewhere", sha("3")]],
      remappings: "mathlib/=lib/mathlib/src/\nghost/=lib/ghost/src/\nfloating/=lib/floating/src/\nnowhere/=vendor/none/\n",
      packageJson: JSON.stringify({ dependencies: { "@oz/contracts": "5.0.2" } }), lock: JSON.stringify({ packages: { "node_modules/@oz/contracts": { version: "5.0.2", resolved: "https://registry.npmjs.org/x.tgz", integrity: "sha512-AAAA" } } }),
      served: { "acme/mathlib": ["src/MathLib.sol"] },
    });
    expect(c.status).toBe("partial");
    expect(c.dependencies.resolved.map((d) => d.name)).toEqual(["lib/mathlib"]);
    expect(c.dependencies.unresolved_by_reason).toEqual({ disallowed_host: 1, package_not_acquired: 1, remapping_target_missing: 1, unavailable: 1, unpinned: 1 });
    expect(c.dependencies.unresolved.find((d) => d.name === "@oz/contracts")).toMatchObject({ kind: "package", version: "5.0.2", reason_code: "package_not_acquired", imported_by_analysed_sources: 1 });
    expect(c.dependencies.unresolved.find((d) => d.name === "lib/elsewhere")).toMatchObject({ reason_code: "disallowed_host", imported_by_analysed_sources: 0 });
    expect(c.imports).toMatchObject({ total: 5, from_dependencies: 1, in_snapshot: 0 });
    expect(c.imports.unresolved.map((u) => u.import).sort()).toEqual(["./Absent.sol", "@oz/contracts/X.sol", "floating/F.sol", "ghost/Ghost.sol"]);
    expect(c.unsupported_features.by_feature["inline-assembly"]).toBe(1);
    expect(c.sources.discovered).toBe(2); expect(c.sources.analysed).toBe(1);
    expect(c.sources.not_analysed).toEqual([{ file: "src/Broken.sol", reason: expect.stringMatching(/^parser problem: /), provenance: "analyze_structure.output.problems" }]);
    expect(codes(c).sort()).toEqual(["dependency_unresolved", "parse_problem", "unresolved_import", "unsupported_feature"]);
    for (const p of c.partial_because) expect(p.count).toBeGreaterThan(0);
    const md = renderCoverageMarkdown(c);
    expect(md).toMatch(/Sources: 2 discovered, 1 analysed/); expect(md).toMatch(/\*\*4 unresolved\*\*/); expect(md).toMatch(/PARTIAL because:/);
  });

  it("a run without a dependency stage: unresolved imports still make it PARTIAL, and the dependencies read `not_requested`, never `resolved`", async () => {
    const { coverage: c } = await coverageOf({ sources: [{ path: "src/App.sol", text: app(["mathlib/MathLib.sol"]) }], dependencyStage: false });
    expect(c.status).toBe("partial"); expect(codes(c)).toEqual(["unresolved_import"]);
    expect(c.dependencies).toMatchObject({ status: "not_requested", manifest_digest: null, resolved: [], unresolved: [] });
    expect(c.imports.unresolved[0]!.reason).toMatch(/dependency acquisition was not requested/);
    // and with nothing imported from outside, the same run is complete
    expect((await coverageOf({ sources: [{ path: "src/App.sol", text: app([]) }], dependencyStage: false })).coverage.status).toBe("complete");
  });

  it("records that cannot establish coverage never read as complete: no model, skipped content, a dependency stage without a manifest", () => {
    const base: Omit<CoverageInputs, "model"> = { files: [{ path: "a.sol", stored: true, skip_reason: null }], analysis: { problems: [], contracts: 1, functions: 1 }, imports: { facts: [], provenance: "test" }, dependencies: null };
    expect(deriveCoverage({ ...base, model: null })).toMatchObject({ status: "partial", unsupported_features: { status: "not_recorded" }, partial_because: [{ code: "model_not_readable", count: 1 }] });
    const m = { sha256: "a".repeat(64), inputs: ["a.sol"], unknowns: [] };
    expect(deriveCoverage({ ...base, model: m }).status).toBe("complete");
    expect(deriveCoverage({ ...base, model: m, imports: null })).toMatchObject({ status: "partial", imports: { status: "not_recorded" } });
    expect(deriveCoverage({ ...base, model: m, dependencies: { unreadable: "the stage did not succeed" } })).toMatchObject({ status: "partial", dependencies: { status: "not_recorded" } });
    const skipped = deriveCoverage({ ...base, model: m, files: [...base.files, { path: "big.sol", stored: false, skip_reason: "oversize" }] });
    expect(skipped).toMatchObject({ status: "partial", solidity_files: 1, sources: { discovered: 2, analysed: 1, not_analysed: [{ file: "big.sol", reason: expect.stringMatching(/content not stored \(oversize\)/) }] } });
    expect(deriveCoverage({ ...base, model: m, files: [] })).toMatchObject({ status: "not_analysable", partial_because: [] });
    expect(deriveCoverage({ ...base, model: m, analysis: null })).toMatchObject({ status: "not_analysed" });
  });
});

describe("review M3: manifest limitations, partial dependencies and undeclared-but-unresolved dependency config lower the status", () => {
  const files = [{ path: "src/A.sol", stored: true, skip_reason: null }];
  const model = { sha256: "a".repeat(64), inputs: ["src/A.sol"], unknowns: [] };
  const base = { files, analysis: { problems: [], contracts: 1, functions: 0 }, model, imports: { facts: [], provenance: "test" } };
  const resolveWith = async (config: ConfigFiles, entries: TreeEntry[], completeness: "complete" | "partial" = "complete") => resolveDependencySet({
    tree: async (repository) => repository === "acme/app" ? { treeSha: sha("e"), entries: [blob("src/A.sol"), ...entries] } : { treeSha: sha("t"), entries: [] },
    configFiles: async () => config,
    acquire: async (dep) => ({ ok: true, snapshotId: `snap:${dep.repository}`, treeSha: sha("t"), manifestSha256: "e".repeat(64), fileCount: 1, storedBytes: 1, completeness }),
  }, { snapshotId: "parent", repository: "acme/app", commitSha: sha("a"), manifestSha256: "f".repeat(64) });

  it("config_unreadable and package_unpinned limitations make it partial, each with its reason", async () => {
    const m = await resolveWith({ "remappings.txt": "@oz/=node_modules/@openzeppelin/contracts/\nthis line is broken\n", "package.json": "{not json" }, []);
    expect(m.limitations.map((l) => l.code).sort()).toEqual(["config_unreadable", "config_unreadable", "package_unpinned"]);
    const c = deriveCoverage({ ...base, dependencies: m });
    expect(c.status).toBe("partial");
    const lim = c.partial_because.find((p) => p.code === "dependency_limitation");
    expect(lim).toMatchObject({ count: 3, detail: expect.stringMatching(/config_unreadable remappings\.txt.*config_unreadable package\.json.*package_unpinned @openzeppelin\/contracts/s) });
  });
  it("a dependency acquired with completeness partial makes it partial", async () => {
    const m = await resolveWith({ ".gitmodules": GM(["lib/dep", "https://github.com/x/dep"]) }, [link("lib/dep", sha("c"))], "partial");
    expect(m.dependencies[0]).toMatchObject({ status: "acquired", completeness: "partial" });
    const c = deriveCoverage({ ...base, dependencies: m });
    expect(c.status).toBe("partial"); expect(c.partial_because).toEqual([{ code: "dependency_partial", count: 1, detail: expect.stringMatching(/lib\/dep/) }]);
    expect(c.dependencies.status).toBe("partial");
  });
  it("a run with no dependency stage on a snapshot that declares dependencies is partial; one that declares none stays complete", () => {
    for (const declared of [[".gitmodules"], ["remappings.txt"], ["package.json"]]) {
      const c = deriveCoverage({ ...base, dependencies: null, declaredDependencyConfig: declared });
      expect(c.status, declared[0]).toBe("partial");
      expect(c.partial_because).toEqual([{ code: "dependencies_not_resolved", count: 1, detail: expect.stringContaining(declared[0]!) }]);
      expect(c.dependencies.status).toBe("not_requested");
    }
    expect(deriveCoverage({ ...base, dependencies: null, declaredDependencyConfig: [] }).status).toBe("complete");
  });
});
