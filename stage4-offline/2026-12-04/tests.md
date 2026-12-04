# Tests at the evidence commit (code commit a2a33ba, which contains 874cf5b; disposable Postgres 16, local)

| suite | result |
|---|---|
| typecheck | clean |
| unit (`npm test`) | 2054 passed, 1 failed, 26 skipped. The failure is `apps/api/src/brain/forge/selection.test.ts` "no other file computes a sha256 of a repository name for the split": the PR #79 blocker (frozen Stage 3 `half()`), unchanged |
| Stage 4 unit (`scripts/brain-stage4.test.ts`, `candidate-uc-send-2.test.ts`, `target-brief.test.ts`) | 22 passed |
| integration, owner role | 678 passed, 5 failed, 6 skipped |
| integration, restricted runtime role | 679 passed, 4 failed, 6 skipped |

Every failing integration test also fails on `main` 987e4e2 in this container (signed-approvals NEW-1, NEW-3, R4;
worker-approval-gate exit 78; worker-loop "terminates every connection", owner mode only). The new `collection-only` integration
tests pass in both modes.

`npm test` rewrites two tracked files (`at-enf/result.json`, `EX01-BASELINE-PROOF.json`), as it does on `main`; they were restored
after each run and are not in any commit.
