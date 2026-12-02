import { describe, expect, it } from "vitest";
import type { RepositoryIdentity, ResolvedCommit } from "../acquisition/github-source.js";
import { pinCommit, PinRefused } from "./pin-commit.js";

/** P4 pinning against a scripted GitHub (no network). */
const A = "a".repeat(40); const T = "b".repeat(40);
function gh(identity: Partial<RepositoryIdentity> = {}, commit: Partial<ResolvedCommit> = {}) {
  const calls: string[] = [];
  return {
    calls,
    async getRepository(o: string, r: string) { calls.push(`repo ${o}/${r}`); return { repositoryId: 42, fullName: "Acme/Vault", defaultBranch: "main", archived: false, fork: false, ...identity }; },
    async resolveCommit(o: string, r: string, ref: string | undefined) { calls.push(`commit ${o}/${r}@${ref}`); return { commitSha: A, treeSha: T, ...commit }; },
  };
}
const code = async (p: Promise<unknown>) => { try { await p; return "pinned"; } catch (e) { return e instanceof PinRefused ? e.code : `other: ${(e as Error).message}`; } };
const now = () => new Date("2026-12-03T01:02:03.456Z");

describe("P4: pinning the exact commit of a mapped repository", () => {
  it("records the default branch's head with its provenance, to the second", async () => {
    const s = gh();
    const p = await pinCommit(s, { repository: "acme/vault", expectedRepositoryId: 42, now });
    expect(p).toEqual({ repository: "acme/vault", url: "https://github.com/acme/vault", repository_id: 42, branch: "main", commit: A, tree: T,
      retrieved_at: "2026-12-03T01:02:03Z", source: "GitHub REST API (repository + commits endpoints), branch head", notes: [] });
    expect(s.calls).toEqual(["repo acme/vault", "commit acme/vault@main"]); // the branch is read once; a branch name is never the pin
  });
  it("refuses when GitHub's repository id is not the mapping's (renamed, transferred or re-created)", async () => {
    const s = gh({ repositoryId: 43 });
    expect(await code(pinCommit(s, { repository: "acme/vault", expectedRepositoryId: 42 }))).toBe("repository_id_mismatch");
    expect(s.calls).toEqual(["repo acme/vault"]); // no commit read
  });
  it("refuses an archived repository and a malformed commit or tree", async () => {
    expect(await code(pinCommit(gh({ archived: true }), { repository: "acme/vault", expectedRepositoryId: 42 }))).toBe("archived");
    expect(await code(pinCommit(gh({}, { commitSha: "abc123" }), { repository: "acme/vault", expectedRepositoryId: 42 }))).toBe("invalid_commit");
    expect(await code(pinCommit(gh({}, { commitSha: A.toUpperCase() }), { repository: "acme/vault", expectedRepositoryId: 42 }))).toBe("invalid_commit");
    expect(await code(pinCommit(gh({}, { treeSha: "x" }), { repository: "acme/vault", expectedRepositoryId: 42 }))).toBe("invalid_commit");
  });
  it("refuses invalid input before any request", async () => {
    const s = gh();
    expect(await code(pinCommit(s, { repository: "not a repo", expectedRepositoryId: 42 }))).toBe("invalid_repository");
    expect(await code(pinCommit(s, { repository: "acme/vault", expectedRepositoryId: 0 }))).toBe("invalid_repository");
    expect(await code(pinCommit(s, { repository: "acme/vault", expectedRepositoryId: 1.5 }))).toBe("invalid_repository");
    expect(s.calls).toEqual([]);
  });
  it("notes a rename, a non-default branch and a fork, without hiding them", async () => {
    const p = await pinCommit(gh({ fullName: "acme-labs/vault", fork: true }), { repository: "acme/vault", expectedRepositoryId: 42, branch: "release", now });
    expect(p.repository).toBe("acme-labs/vault");
    expect(p.branch).toBe("release");
    expect(p.notes).toEqual([
      "GitHub now names this repository acme-labs/vault (requested acme/vault); same repository id",
      "branch release is not the default branch (main)",
      "the repository is a fork",
    ]);
  });
});
