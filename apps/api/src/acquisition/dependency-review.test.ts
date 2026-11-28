import { describe, expect, it } from "vitest";
import { isSafeRemapping } from "../engine/tools/slither.js";
import { AcquisitionError } from "./errors.js";
import { resolveDependencySet, usableRemappings, type ConfigFiles, type DependencyIo, type DependencyManifest } from "./dependencies.js";
import type { TreeEntry } from "./github-source.js";

/** Regression tests for the independent review of the dependency resolver (C3.1). Each failed on the code the review probed. Fixtures only. */
const sha = (c: string) => c.repeat(40);
const blob = (path: string): TreeEntry => ({ path, mode: "100644", type: "blob", sha: sha("b"), size: 1 });
const link = (path: string, commit: string): TreeEntry => ({ path, mode: "160000", type: "commit", sha: commit });
const PARENT = { snapshotId: "parent", repository: "owner/repo", commitSha: sha("a"), manifestSha256: "f".repeat(64) };
const GM = `[submodule "d"]\n\tpath = lib/dep\n\turl = https://github.com/x/dep\n`;
async function resolve(tree: TreeEntry[], config: ConfigFiles): Promise<DependencyManifest> {
  const io: DependencyIo = {
    tree: async (r, c) => { if (r === "owner/repo") return { treeSha: sha("e"), entries: tree }; if (/^x\//.test(r)) return { treeSha: `${c.slice(0, 39)}0`, entries: [blob("src/A.sol")] }; throw new AcquisitionError("commit_unavailable", "no"); },
    configFiles: async (id) => (id === "parent" ? config : {}),
    acquire: async (dep) => ({ ok: true, snapshotId: `snap:${dep.repository}`, treeSha: `${dep.commitSha.slice(0, 39)}0`, manifestSha256: "e".repeat(64), fileCount: 1, storedBytes: 100, completeness: "complete" }),
  };
  return resolveDependencySet(io, PARENT);
}

describe("H2: a remapping cannot leave the snapshot through a dependency path", () => {
  it("`x/=lib/dep/../../../../etc/` is refused, recorded with a limitation, and never offered to a compiler", async () => {
    const m = await resolve([blob("src/A.sol"), link("lib/dep", sha("1"))], { ".gitmodules": GM,
      "remappings.txt": ["x/=lib/dep/../../../../etc/", "ok/=lib/dep/src/", "../up/=lib/dep/src/", "y/=lib/dep/./src/", "z/=lib/dep//src/", "abs/=/etc/", "w/=lib/dep/..", "ctx/../a:q/=lib/dep/src/", "b\\c/=lib/dep/src/"].join("\n") });
    expect(m.dependencies[0]!.status).toBe("acquired");
    const by = Object.fromEntries(m.remappings.map((r) => [`${r.context ? `${r.context}:` : ""}${r.prefix}`, r]));
    expect(by["ok/"]).toMatchObject({ available: true, resolves_to: { kind: "dependency", path: "lib/dep", status: "acquired" } });
    for (const bad of ["x/", "../up/", "y/", "z/", "abs/", "w/", "ctx/../a:q/", "b\\\\c/"]) { expect(by[bad], bad).toMatchObject({ available: false, resolves_to: { kind: "refused" } }); expect((by[bad]!.resolves_to as { reason: string }).reason.length).toBeGreaterThan(20); }
    expect(usableRemappings(m)).toEqual(["ok/=lib/dep/src/"]); // was: the traversal was `available` and returned here
    expect(m.limitations.filter((l) => l.code === "remapping_refused")).toHaveLength(8);
    expect(m.limitations.find((l) => l.subject === "x/=lib/dep/../../../../etc/")).toMatchObject({ code: "remapping_refused", reason: expect.stringMatching(/`\.`, `\.\.` or empty path segment.*never passed to a compiler/) });
  });
  it("the compiler runner refuses a remapping with a `.`, `..` or empty segment on its own (defence in depth)", () => {
    for (const ok of ["ok/=lib/dep/src/", "@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/", "ctx:a/=lib/b/", "demo/=src/demo/", "a.b/=lib/a.b/", "a..b/=lib/x/"]) expect(isSafeRemapping(ok), ok).toBe(true);
    for (const bad of ["x/=lib/dep/../../../../etc/", "x/=../etc/", "../x/=lib/a/", "x/=lib/./a/", "x/=lib//a/", "x/=/etc/", "/x/=lib/a/", "c/../d:x/=lib/a/", "x/=lib/a/..", "x/=a b", "--allow-paths=/", "x/=lib/a/ --allow-paths /", "x=", "=y", "x/=lib/a/=b"]) expect(isSafeRemapping(bad), bad).toBe(false);
  });
});
