import type { RepositorySource } from "../acquisition/github-source.js";
import { parseRepositoryName } from "../acquisition/github-source.js";

/**
 * P4 (docs/operational-recovery-first-investigation.md §2.1a): pin the exact commit of a mapped repository before the owner approves it.
 * The production mapping (bounty_repository_mappings) records the repository, its default branch and GitHub's numeric repository id, and
 * NO commit. A branch name is not a pin. This reads the branch head from GitHub once and records it with its provenance, refusing when:
 * - GitHub's repository id differs from the mapping's (renamed, transferred or re-created repository: the owner must re-check);
 * - the repository is archived;
 * - the commit GitHub returns is not a full 40-hex id.
 * The record is what the owner reviews and signs (as an exact commit); later movement of the branch changes nothing that was approved.
 */
export type PinnedCommit = {
  repository: string;            // lower-case owner/name as GitHub reports it now
  url: string;                   // https://github.com/<owner>/<name>
  repository_id: number;         // GitHub's numeric id (matches the mapping)
  branch: string;                // the branch whose head was read
  commit: string;                // 40-hex commit id: the pin
  tree: string;                  // 40-hex tree id of that commit
  retrieved_at: string;          // UTC, to the second
  source: "GitHub REST API (repository + commits endpoints), branch head";
  notes: string[];
};

export class PinRefused extends Error {
  constructor(readonly code: "invalid_repository" | "repository_id_mismatch" | "archived" | "invalid_commit", message: string) { super(message); this.name = "PinRefused"; }
}

const HEX40 = /^[0-9a-f]{40}$/;

export async function pinCommit(source: Pick<RepositorySource, "getRepository" | "resolveCommit">, input: { repository: string; expectedRepositoryId: number; branch?: string; now?: () => Date }): Promise<PinnedCommit> {
  let parsed: { owner: string; repo: string };
  try { parsed = parseRepositoryName(input.repository); } catch (error) { throw new PinRefused("invalid_repository", error instanceof Error ? error.message : String(error)); }
  if (!Number.isSafeInteger(input.expectedRepositoryId) || input.expectedRepositoryId <= 0) throw new PinRefused("invalid_repository", "the mapping's repository id must be a positive integer");
  const identity = await source.getRepository(parsed.owner, parsed.repo);
  if (identity.repositoryId !== input.expectedRepositoryId) {
    throw new PinRefused("repository_id_mismatch", `GitHub reports repository id ${identity.repositoryId} for ${input.repository}, but the mapping recorded ${input.expectedRepositoryId}: renamed, transferred or re-created; re-check the mapping before pinning`);
  }
  if (identity.archived) throw new PinRefused("archived", `${identity.fullName} is archived`);
  const branch = input.branch ?? identity.defaultBranch;
  const resolved = await source.resolveCommit(parsed.owner, parsed.repo, branch);
  if (!HEX40.test(resolved.commitSha) || !HEX40.test(resolved.treeSha)) throw new PinRefused("invalid_commit", "GitHub did not return full 40-hex commit and tree ids");
  const repository = identity.fullName.toLowerCase();
  const notes: string[] = [];
  if (repository !== `${parsed.owner}/${parsed.repo}`.toLowerCase()) notes.push(`GitHub now names this repository ${identity.fullName} (requested ${input.repository}); same repository id`);
  if (input.branch && input.branch !== identity.defaultBranch) notes.push(`branch ${input.branch} is not the default branch (${identity.defaultBranch})`);
  if (identity.fork) notes.push("the repository is a fork");
  return {
    repository, url: `https://github.com/${repository}`, repository_id: identity.repositoryId, branch,
    commit: resolved.commitSha, tree: resolved.treeSha,
    retrieved_at: (input.now ?? (() => new Date()))().toISOString().replace(/\.\d{3}Z$/, "Z"),
    source: "GitHub REST API (repository + commits endpoints), branch head", notes,
  };
}
