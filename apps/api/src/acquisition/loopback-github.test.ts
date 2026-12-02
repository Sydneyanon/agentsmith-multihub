import { afterAll, describe, expect, it } from "vitest";
import { AcquisitionError } from "./errors.js";
import { GitHubSource } from "./github-source.js";
import { buildGitFixture, type GitFixture } from "./testing/git-fixture.js";
import { startLoopbackGitHub } from "./testing/loopback-github.js";

/**
 * usx-investigation-1 blocker (regression): a real dependency set pins ONE repository at SEVERAL commits (USX: openzeppelin-contracts at
 * two commits, forge-std at seven). The stand-in served one commit per repository, so every later commit replaced the earlier one and
 * the dependency stage could not acquire both. It now serves each added commit, and the production GitHubSource reads each of them.
 */
describe("loopback GitHub stand-in: one repository at several commits", () => {
  const made: GitFixture[] = [];
  afterAll(() => made.forEach((f) => f.cleanup()));
  it("serves the commit, tree and archive of every added commit; refs follow the latest add; an unknown commit is refused", async () => {
    const a = buildGitFixture([{ path: "src/A.sol", content: "contract A {}\n" }], { owner: "acme", repo: "lib" });
    const b = buildGitFixture([{ path: "src/B.sol", content: "contract B {}\n" }], { owner: "acme", repo: "lib" });
    made.push(a, b);
    expect(a.commitSha).not.toBe(b.commitSha);
    const gh = await startLoopbackGitHub();
    try {
      gh.add(a); gh.add(b);
      const s = new GitHubSource({ testOrigins: { api: gh.origin, archive: [gh.origin] }, requestTimeoutMs: 5000 });
      for (const fx of [a, b]) {
        expect(await s.resolveCommit("acme", "lib", fx.commitSha)).toEqual({ commitSha: fx.commitSha, treeSha: fx.treeSha });
        const tree = await s.getTree("acme", "lib", fx.treeSha);
        expect(tree.entries.filter((e) => e.type === "blob").map((e) => e.path)).toEqual(fx === a ? ["src/A.sol"] : ["src/B.sol"]);
        const res = await fetch(`${gh.origin}/repos/acme/lib/tarball/${fx.commitSha}`);
        expect(Buffer.from(await res.arrayBuffer()).equals(fx.tarGz)).toBe(true);
      }
      expect(await s.resolveCommit("acme", "lib", "main")).toMatchObject({ commitSha: b.commitSha });
      await expect(s.resolveCommit("acme", "lib", "f".repeat(40))).rejects.toBeInstanceOf(AcquisitionError);
      expect((await fetch(`${gh.origin}/repos/acme/lib/tarball/${"f".repeat(40)}`)).status).toBe(404);
    } finally { await gh.close(); }
  });
});
