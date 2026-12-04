# LX-0002 amendment A1: the Part B runner never started Slither (harness defect, found before grading)

Dated 2026-12-04, before the LX-0002 grader was run for the first time. No candidate decision had been graded and no Slither outcome had been seen when this was written.

## What happened

The first Part B run (`eval/loop/run-solidifi-slither.ts` as frozen in `prereg.json`) returned `tool_unavailable` for all 350 files.
Every run failed with the same detail, `TOOL_HOST_UNAVAILABLE`.

The runner never registered the process host (`apps/api/src/engine/tools/tool-host/register.ts`). Every entry point that runs tools must do this, for example `scripts/brain-stage5.ts`. So Slither was never started.

`tool_unavailable` is an infrastructure failure, not a Slither outcome. Under the frozen rule it would have counted as `other` and been excluded, which would make Part B `insufficient` for a reason that has nothing to do with the candidate.

## Change

- The runner now imports the tool host before it runs.
- It stops on `tool_unavailable` instead of recording it as an outcome.
- A regression test is added to `selection-learning.test.ts`.
- The void output is kept, not deleted, as `solidifi-slither.void-tool-host.json` in the session's working folder; its summary is recorded in the result.

## What does not change

Unchanged: the hypothesis, the candidate, the grader (`grade-selection.ts`), the material, the order, the metric and the pass rule.

## New frozen hashes (replacing these two entries of prereg.json; prereg.json itself is not edited)

- `eval/loop/run-solidifi-slither.ts`: `1764602ed6ccb7f4317afaa56c2bb6a1c1468c62a952f405f250e33778444f81`
- `apps/api/src/brain/loop/selection-learning.test.ts`: `c82f64163b07d456e4a318c5ff25d1dc3a2f7b3e2ab515afe8439fbea34e14d6`
