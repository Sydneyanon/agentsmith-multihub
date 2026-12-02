import { githubSourceFromEnv } from "../acquisition/github-source.js";
import { pinCommit, PinRefused } from "./pin-commit.js";

/**
 * P4 operator CLI (read-only; no database): pin the current head of a mapped repository's branch.
 *   node dist/apps/api/src/approvals/pin-commit-main.js --repository owner/name --repository-id <GitHub id from the mapping> [--branch name]
 * Prints one JSON record (repository, url, repository_id, branch, commit, tree, retrieved_at, source, notes) for the owner's review.
 * Uses GITHUB_TOKEN when set (higher rate limit), otherwise unauthenticated. Exit: 0 pinned; 2 usage; 3 refused (see the message).
 */
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const repository = flag("repository"); const id = flag("repository-id"); const branch = flag("branch");
if (!repository || !id || !/^\d+$/.test(id)) {
  process.stderr.write("usage: pin-commit-main.js --repository owner/name --repository-id <number> [--branch name]\n");
  process.exit(2);
}
try {
  const pinned = await pinCommit(githubSourceFromEnv(), { repository, expectedRepositoryId: Number(id), ...(branch ? { branch } : {}) });
  process.stdout.write(`${JSON.stringify(pinned, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof PinRefused ? `refused (${error.code})` : "failed"}: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = error instanceof PinRefused ? 3 : 1;
}
