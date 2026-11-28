import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AcquisitionError } from "./errors.js";
import { DEFAULT_DEPENDENCY_LIMITS, MAX_RECORDED_DEPENDENCIES, resolveDependencySet, safeSubmodulePath, submoduleRepository,
  type ConfigFiles, type DependencyIo, type DependencyManifest, type DependencyRequest } from "./dependencies.js";
import { dependencyStepClaimable } from "./dependency-step.js";
import type { TreeEntry } from "./github-source.js";

/**
 * C3 AUDIT of the dependency resolver, on fixtures only (a pure function of trees and stored configuration files: no source, no network,
 * no database). Each test states one property the resolver must hold against a hostile repository or a hostile hosting response.
 * The acquisition path itself (real git objects, a loopback GitHub, a real database) is audited in
 * integration/dependency-audit.integration.test.ts.
 */
const sha = (c: string) => c.repeat(40);
const blob = (path: string): TreeEntry => ({ path, mode: "100644", type: "blob", sha: sha("b"), size: 1 });
const dir = (path: string): TreeEntry => ({ path, mode: "040000", type: "tree", sha: sha("d") });
const symlink = (path: string): TreeEntry => ({ path, mode: "120000", type: "blob", sha: sha("c"), size: 9 });
const link = (path: string, commit: string): TreeEntry => ({ path, mode: "160000", type: "commit", sha: commit });
const PARENT = { snapshotId: "parent", repository: "acme/app", commitSha: sha("a"), manifestSha256: "f".repeat(64) };
const gm = (...mods: Array<[string, string | null]>) => mods.map(([path, url]) => `[submodule "${path}"]\n\tpath = ${path}\n${url ? `\turl = ${url}\n` : ""}`).join("");

type Calls = { acquire: DependencyRequest[]; tree: Array<[string, string]> };
function world(parentTree: TreeEntry[], gitmodules: string, o: { trees?: Record<string, TreeEntry[]>; config?: Record<string, ConfigFiles>; parent?: typeof PARENT; treeShaOf?: (repository: string, commit: string) => string } = {}): { io: DependencyIo; calls: Calls } {
  const calls: Calls = { acquire: [], tree: [] }; const parent = o.parent ?? PARENT;
  const treeSha = o.treeShaOf ?? ((_r: string, c: string) => `${c.slice(0, 39)}0`);
  return { calls, io: {
    tree: async (repository, commitSha) => {
      calls.tree.push([repository, commitSha]);
      if (repository === parent.repository && commitSha === parent.commitSha) return { treeSha: treeSha(repository, commitSha), entries: parentTree };
      const t = o.trees?.[`${repository}@${commitSha}`]; if (!t) throw new AcquisitionError("commit_unavailable", "no such commit");
      return { treeSha: treeSha(repository, commitSha), entries: t };
    },
    configFiles: async (id) => (id === parent.snapshotId ? { ".gitmodules": gitmodules } : o.config?.[id] ?? {}),
    acquire: async (dep) => {
      calls.acquire.push(dep);
      if (!o.trees?.[`${dep.repository}@${dep.commitSha}`]) return { ok: false, code: "unavailable", reason: `commit_unavailable: ${dep.repository} does not serve ${dep.commitSha}` };
      return { ok: true, snapshotId: `snap:${dep.repository}`, treeSha: `${dep.commitSha.slice(0, 39)}0`, manifestSha256: "e".repeat(64), fileCount: 1, storedBytes: 10, completeness: "complete" };
    },
  } };
}
const statusOf = (m: DependencyManifest) => Object.fromEntries(m.dependencies.map((d) => [d.path, d.status]));
const limitationOf = (m: DependencyManifest, subject: string) => m.limitations.find((l) => l.subject === subject);

describe("C3 audit: what is fetched, and at which commit", () => {
  it("a submodule is acquired ONLY at the commit the parent tree's gitlink holds; that commit, its source and its parent are recorded", async () => {
    const w = world([blob("src/A.sol"), link("lib/ok", sha("1")), link("lib/also", sha("2"))], gm(["lib/ok", "https://github.com/o/ok"], ["lib/also", "git@github.com:o/also.git"]), { trees: { [`o/ok@${sha("1")}`]: [blob("a.sol")], [`o/also@${sha("2")}`]: [blob("b.sol")] } });
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire.map((d) => [d.path, d.repository, d.commitSha, d.sourceUrl])).toEqual([["lib/also", "o/also", sha("2"), "https://github.com/o/also"], ["lib/ok", "o/ok", sha("1"), "https://github.com/o/ok"]]);
    for (const d of m.dependencies) {
      expect(d).toMatchObject({ status: "acquired", pin_established_by: "gitlink_in_parent_tree", depth: 1, parent: { repository: "acme/app", commit_sha: sha("a"), tree_sha: `${sha("a").slice(0, 39)}0` } });
      expect(d.tree_sha).toMatch(/^[0-9a-f]{40}$/); expect(d.manifest_sha256).toMatch(/^[0-9a-f]{64}$/); expect(d.snapshot_id).toBe(`snap:${d.repository}`);
    }
    // every tree ever asked for is (repository, 40-hex commit): the parent's pinned commit, then each dependency's pinned commit
    for (const [, commit] of w.calls.tree) expect(commit).toMatch(/^[0-9a-f]{40}$/);
    expect(new Set(w.calls.tree.map(([r, c]) => `${r}@${c}`))).toEqual(new Set([`acme/app@${sha("a")}`, `o/ok@${sha("1")}`, `o/also@${sha("2")}`]));
  });

  it("no path resolves a branch or a floating ref: an unpinned submodule, and a 'gitlink' that is not a commit id, are never fetched", async () => {
    const floating = ["main", "HEAD", "refs/heads/main", "v1.2.3", sha("1").slice(0, 7), sha("a").toUpperCase(), `${sha("1")} `, `${sha("1")}1`, ""];
    const tree = [blob("src/A.sol"), ...floating.map((ref, i) => link(`lib/f${i}`, ref))];
    const w = world(tree, gm(["lib/declared-only", "https://github.com/o/declared-only"], ...floating.map((_, i) => [`lib/f${i}`, `https://github.com/o/f${i}`] as [string, string])));
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire).toEqual([]); // nothing was requested from any source
    expect(w.calls.tree).toEqual([["acme/app", sha("a")]]);
    expect(m.dependencies.every((d) => d.status === "unpinned" && d.pinned_commit === null && d.pin_established_by === null && d.snapshot_id === null)).toBe(true);
    expect(m.dependencies).toHaveLength(floating.length + 1);
    expect(m.dependencies.find((d) => d.path === "lib/declared-only")!.reason).toMatch(/has no gitlink at lib\/declared-only: there is no pinned commit, and a branch head is never fetched/);
    expect(m.dependencies.find((d) => d.path === "lib/f0")!.reason).toMatch(/gives no commit id .* a branch, tag or other ref is never resolved/);
    expect(m.limitations.filter((l) => l.code === "unpinned")).toHaveLength(floating.length + 1); // each one is a recorded limitation, none is silent
  });

  it("a gitlink the source does not serve is recorded as unavailable with the commit it was pinned at; a source that answers with another tree is an integrity error", async () => {
    const w = world([link("lib/ghost", sha("4"))], gm(["lib/ghost", "https://github.com/o/ghost"]));
    const m = await resolveDependencySet(w.io, PARENT);
    expect(m.dependencies[0]).toMatchObject({ path: "lib/ghost", status: "unavailable", pinned_commit: sha("4"), pin_established_by: "gitlink_in_parent_tree", repository: "o/ghost", snapshot_id: null, tree_sha: null, manifest_sha256: null });
    expect(limitationOf(m, "lib/ghost")).toMatchObject({ code: "unavailable", established_by: "acquisition", reason: expect.stringMatching(/does not serve 4{40}/) });
    // the tree the source lists for the pinned commit is not the tree of the acquired snapshot: refused as a whole, never recorded as acquired
    const lying = world([link("lib/ok", sha("1"))], gm(["lib/ok", "https://github.com/o/ok"]), { trees: { [`o/ok@${sha("1")}`]: [blob("a.sol")] }, treeShaOf: (r, c) => (r === "o/ok" ? sha("9") : `${c.slice(0, 39)}0`) });
    await expect(resolveDependencySet(lying.io, PARENT)).rejects.toMatchObject({ code: "commit_mismatch", message: expect.stringMatching(/differs from the acquired snapshot's/) });
  });
});

describe("C3 audit: hostile .gitmodules and hostile trees", () => {
  it("a URL with path traversal, another host, credentials, an address or a local path is refused by name and never fetched", async () => {
    const bad = ["https://github.com/o/../../evil/r", "https://github.com/o/r/../../../etc", "https://github.com/../r", "https://github.com/o/r/extra", "https://github.com/o%2f..%2fx/r", "https://github.com/o/r%00",
      "https://gitlab.com/o/r.git", "https://github.com.evil.example/o/r", "https://evil.example/github.com/o/r", "https://github.com@evil.example/o/r", "https://github.com:443@evil.example/o/r", "https://user:pw@evil.example/o/r",
      "http://169.254.169.254/latest/meta-data", "http://127.0.0.1:5432/o/r", "http://[::1]/o/r", "ssh://git@internal.host/o/r", "git://evil.example/o/r", "file:///etc/passwd", "/etc/passwd", "C:\\repos\\r", "../../../escape", "..", "javascript:alert(1)", "ext::sh -c id", "-oProxyCommand=id"];
    for (const url of bad) expect(submoduleRepository(url, "acme/app").ok, url).toBe(false);
    const w = world(bad.map((_, i) => link(`lib/b${i}`, sha("1"))), gm(...bad.map((url, i) => [`lib/b${i}`, url] as [string, string])));
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire).toEqual([]); expect(w.calls.tree).toEqual([["acme/app", sha("a")]]);
    expect(m.dependencies.map((d) => d.status)).toEqual(bad.map(() => "disallowed_host"));
    expect(m.dependencies.every((d) => d.source_url === null && d.repository === null && d.snapshot_id === null)).toBe(true);
    expect(m.limitations.filter((l) => l.code === "disallowed_host")).toHaveLength(bad.length);
    // whatever form an accepted URL has, the ONLY thing requested is owner/repository on the one allowed host: the URL itself is never fetched
    const ok = world([link("lib/a", sha("1")), link("lib/b", sha("2"))], gm(["lib/a", "https://token:x-oauth-basic@github.com/o/a.git"], ["lib/b", "HTTPS://GitHub.com/o/b/"]), { trees: { [`o/a@${sha("1")}`]: [blob("a.sol")], [`o/b@${sha("2")}`]: [blob("b.sol")] } });
    await resolveDependencySet(ok.io, PARENT);
    expect(ok.calls.acquire.map((d) => [d.repository, d.sourceUrl])).toEqual([["o/a", "https://github.com/o/a"], ["o/b", "https://github.com/o/b"]]);
  });

  it("the URL is read from the .gitmodules of the commit being analysed: a URL changed between commits changes only that commit's set", async () => {
    const tree = [link("lib/dep", sha("1"))]; const trees = { [`o/original@${sha("1")}`]: [blob("a.sol")], [`attacker/fork@${sha("1")}`]: [blob("a.sol")] };
    const before = world(tree, gm(["lib/dep", "https://github.com/o/original"]), { trees });
    const afterParent = { ...PARENT, snapshotId: "parent-2", commitSha: sha("c") };
    const after = world(tree, gm(["lib/dep", "https://github.com/attacker/fork"]), { trees, parent: afterParent });
    const m1 = await resolveDependencySet(before.io, PARENT); const m2 = await resolveDependencySet(after.io, afterParent);
    expect([m1.dependencies[0]!.repository, m2.dependencies[0]!.repository]).toEqual(["o/original", "attacker/fork"]);
    expect(before.calls.acquire.map((d) => d.repository)).toEqual(["o/original"]); expect(after.calls.acquire.map((d) => d.repository)).toEqual(["attacker/fork"]);
    // the same pinned commit from another source is another dependency set: the digest covers the source, and each record names its parent commit
    expect(m1.digest).not.toBe(m2.digest);
    expect([m1.dependencies[0]!.parent.commit_sha, m2.dependencies[0]!.parent.commit_sha]).toEqual([sha("a"), sha("c")]);
    expect([m1.dependencies[0]!.declared_url, m2.dependencies[0]!.declared_url]).toEqual(["https://github.com/o/original", "https://github.com/attacker/fork"]);
  });

  it("a symlink, a file or a directory at a declared submodule path is not a pin: recorded as unpinned, saying what is there", async () => {
    const w = world([symlink("lib/linked"), blob("lib/file"), dir("lib/vendored"), blob("lib/vendored/V.sol")], gm(["lib/linked", "https://github.com/o/linked"], ["lib/file", "https://github.com/o/file"], ["lib/vendored", "https://github.com/o/vendored"]));
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire).toEqual([]);
    expect(statusOf(m)).toEqual({ "lib/file": "unpinned", "lib/linked": "unpinned", "lib/vendored": "unpinned" });
    expect(m.dependencies.find((d) => d.path === "lib/linked")!.reason).toMatch(/has a SYMLINK, not a gitlink, at lib\/linked/);
    expect(m.dependencies.find((d) => d.path === "lib/file")!.reason).toMatch(/has a file, not a gitlink,/);
    expect(m.dependencies.find((d) => d.path === "lib/vendored")!.reason).toMatch(/has a directory, not a gitlink,/);
  });

  it("a path declared or pinned twice with different values is a conflict: neither value is chosen and nothing is fetched", async () => {
    const twice = `${gm(["lib/dup", "https://github.com/o/first"])}${gm(["lib/dup", "https://github.com/attacker/second"])}${gm(["lib/same", "https://github.com/o/same"])}${gm(["lib/same", "https://github.com/o/same"])}`;
    const w = world([link("lib/dup", sha("1")), link("lib/same", sha("2")), link("lib/two-pins", sha("3")), link("lib/two-pins", sha("4"))], `${twice}${gm(["lib/two-pins", "https://github.com/o/two"])}`,
      { trees: { [`o/same@${sha("2")}`]: [blob("a.sol")], [`o/first@${sha("1")}`]: [blob("a.sol")], [`attacker/second@${sha("1")}`]: [blob("a.sol")], [`o/two@${sha("3")}`]: [blob("a.sol")], [`o/two@${sha("4")}`]: [blob("a.sol")] } });
    const m = await resolveDependencySet(w.io, PARENT);
    expect(statusOf(m)).toEqual({ "lib/dup": "path_conflict", "lib/same": "acquired", "lib/two-pins": "path_conflict" }); // an identical repetition is not a conflict
    expect(w.calls.acquire.map((d) => d.repository)).toEqual(["o/same"]);
    expect(m.dependencies.find((d) => d.path === "lib/dup")!.reason).toMatch(/more than once, with different URLs; its source is ambiguous and neither is used/);
    expect(m.dependencies.find((d) => d.path === "lib/two-pins")!.reason).toMatch(/more than once, with different commits; no commit is chosen/);
    expect(m.limitations.filter((l) => l.code === "path_conflict").map((l) => l.subject)).toEqual(["lib/dup", "lib/two-pins"]);
  });

  it("a submodule path that overlaps files of the analysed snapshot, or another submodule, is refused: a dependency never shadows in-scope source", async () => {
    const w = world([blob("src/Vault.sol"), link("src", sha("1")), link("lib/outer", sha("2")), link("lib/outer/inner", sha("3")), link("lib/clean", sha("4")), blob("lib/shadow/Real.sol"), link("lib/shadow", sha("5"))],
      gm(["src", "https://github.com/attacker/src"], ["lib/outer", "https://github.com/o/outer"], ["lib/outer/inner", "https://github.com/o/inner"], ["lib/clean", "https://github.com/o/clean"], ["lib/shadow", "https://github.com/attacker/shadow"]),
      { trees: Object.fromEntries([["attacker/src", "1"], ["o/outer", "2"], ["o/inner", "3"], ["o/clean", "4"], ["attacker/shadow", "5"]].map(([r, c]) => [`${r}@${sha(c!)}`, [blob("x.sol")]])) });
    const m = await resolveDependencySet(w.io, PARENT);
    expect(statusOf(m)).toEqual({ "lib/clean": "acquired", "lib/outer": "path_conflict", "lib/outer/inner": "path_conflict", "lib/shadow": "path_conflict", src: "path_conflict" });
    expect(w.calls.acquire.map((d) => d.path)).toEqual(["lib/clean"]);
    expect(m.dependencies.find((d) => d.path === "src")!.reason).toMatch(/also holds src\/Vault\.sol at or below it/);
  });

  it("an unsafe submodule path (traversal, absolute, empty or dot segments, backslash) is never used as a directory and never fetched", async () => {
    const unsafe = ["../outside", "lib/../../outside", "/abs/path", "lib//double", "lib/./dot", "lib\\back", "..", "."];
    for (const p of unsafe) expect(safeSubmodulePath(p), p).toBe(false);
    for (const p of ["lib/forge-std", "a", "lib/a..b", "lib/.hidden", "lib/@scope/x"]) expect(safeSubmodulePath(p), p).toBe(true);
    const w = world(unsafe.map((p) => link(p, sha("1"))), gm(...unsafe.map((p) => [p, "https://github.com/o/r"] as [string, string])), { trees: { [`o/r@${sha("1")}`]: [blob("x.sol")] } });
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire).toEqual([]);
    expect(m.dependencies.every((d) => d.status === "unrepresentable_path" && d.snapshot_id === null && d.source_url === null)).toBe(true);
    expect(m.dependencies).toHaveLength(unsafe.length);
  });

  it("a huge count is bounded: at most the configured number is fetched, at most 500 are recorded one by one, and the rest is stated, not dropped", async () => {
    const N = 5000; const names = Array.from({ length: N }, (_, i) => `lib/d${String(i).padStart(4, "0")}`);
    const trees = Object.fromEntries(names.map((_, i) => [`o/d${i}@${sha("1")}`, [blob("x.sol")]]));
    const w = world(names.map((p) => link(p, sha("1"))), gm(...names.map((p, i) => [p, `https://github.com/o/d${i}`] as [string, string])), { trees });
    const m = await resolveDependencySet(w.io, PARENT);
    expect(w.calls.acquire).toHaveLength(DEFAULT_DEPENDENCY_LIMITS.maxDependencies); // 24 by default
    expect(m.dependencies).toHaveLength(MAX_RECORDED_DEPENDENCIES);
    expect(m.dependencies.filter((d) => d.status === "acquired")).toHaveLength(DEFAULT_DEPENDENCY_LIMITS.maxDependencies);
    expect(m.dependencies.filter((d) => d.status === "dependency_limit_reached")).toHaveLength(MAX_RECORDED_DEPENDENCIES - DEFAULT_DEPENDENCY_LIMITS.maxDependencies);
    expect(limitationOf(m, `${N - MAX_RECORDED_DEPENDENCIES} further submodule paths`)).toMatchObject({ code: "dependency_limit_reached", reason: expect.stringMatching(/not recorded one by one and none of them was fetched/) });
    expect(limitationOf(m, ".gitmodules")).toMatchObject({ code: "config_unreadable", reason: expect.stringMatching(/declares 5000 submodules; only the first 500 were read/) });
    expect(Buffer.byteLength(JSON.stringify(m))).toBeLessThan(1_048_576); // the manifest still fits one blob
    expect(w.calls.tree.length).toBeLessThanOrEqual(1 + DEFAULT_DEPENDENCY_LIMITS.maxDependencies);
  });
});

describe("C3 audit: dependency fetching is OFF unless it is asked for twice", () => {
  it("a worker claims the stage only with the switch set to exactly `true`", () => {
    for (const env of [{}, { DEPENDENCY_ACQUISITION_ENABLED: "" }, { DEPENDENCY_ACQUISITION_ENABLED: "1" }, { DEPENDENCY_ACQUISITION_ENABLED: "TRUE" }, { DEPENDENCY_ACQUISITION_ENABLED: "yes" }, { DEPENDENCY_ACQUISITION_ENABLED: " true" }]) expect(dependencyStepClaimable(env), JSON.stringify(env)).toBe(false);
    expect(dependencyStepClaimable({ DEPENDENCY_ACQUISITION_ENABLED: "true" })).toBe(true);
  });

  it("no deployment or image configuration in the repository turns the switch on", () => {
    const root = join(__dirname, "..", "..", "..", "..");
    const files = [...readdirSync(root).filter((n) => /^fly.*\.toml$|^Dockerfile/.test(n)).map((n) => join(root, n)), ...readdirSync(join(root, "deploy"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))];
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/DEPENDENCY_ACQUISITION_ENABLED/);
  });
});
