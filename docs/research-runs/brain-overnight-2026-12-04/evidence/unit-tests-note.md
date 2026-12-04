# Unit tests, 2026-12-04 (branch claude/brain-stage5-1796376962 at db77887 plus the untracked Stage 6 development files)

- **Command:** `npx vitest run` (the root test script); full log in `unit-tests.log`.
- **Result:** 174 files passed, 1 failed, 1 skipped; 2,090 tests passed, 1 failed, 26 skipped. Typecheck (`npm run -s typecheck`): rc=0.
- **The one failure:** `apps/api/src/brain/forge/selection.test.ts`, "no other file computes a sha256 of a repository name
  for the split". It flags `scripts/brain-cycle/experiments.ts`, line 25:
  `half = (entryId) => parseInt(sha256(entryId).digest("hex")[0], 16) <= 7 ? "dev" : "eval"`.
  - This is the Library entry split (by entry id), not the repository split the test guards. The test's pattern is broad
    enough to match it.
  - **Not introduced tonight.** The file was added in 2f5996c (Brain stage 3) and is unchanged since. It does not exist on
    `main`, so the failure is specific to this branch, not to `main`.
  - **Not fixed.** `experiments.ts` is listed in the Stage 3, Stage 4 and Stage 5 frozen manifests. Editing it would break
    the frozen hashes. The test was not weakened either.
  - **Proposed fix (needs the owner's word):** add `scripts/brain-cycle/experiments.ts` to the test's explicit allow-list,
    with a comment that it splits Library entries, not repositories.
- **Side effects of the run:** the suite rewrites `apps/api/src/engine/enforcement/at-enf/result.json` and
  `docs/research-runs/usx-vertical-slice/author-kit/EX01-BASELINE-PROOF.json`. Both were restored with `git checkout` and
  were not committed.
