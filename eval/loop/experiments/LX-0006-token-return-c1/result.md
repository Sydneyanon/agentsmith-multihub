# LX-0006 result: FAIL under the registered rule (recall check P1)

Graded once on 2026-12-04 at 19:09 UTC, with the grader frozen at registration commit 8cb6798. The DAppSCAN unseen half was checked out only after that push. Raw output: `result.json`.

Material: 501 label files, of which 496 source files were evaluable (5 were byte-identical copies).

| Check (prereg §6) | Overall | Part A | Part B | Result |
|---|---|---|---|---|
| Positive functions (DApps) | 57 (27) | 24 (13) | 33 (14) | sufficient |
| P1 recall ≥ 0.5, each part ≥ 0.4 | **0.456** | 0.542 | **0.394** | ✗ |
| P2 recall +0.30 over active; more TP than active in each part | 0.456 vs 0.018 | 13 vs 1 | 13 vs 0 | ✓ |
| P3 precision above text null (bootstrap lower bound > 0) | 0.113 vs 0.049 [+0.026, +0.104] | 0.120 vs 0.053 | 0.107 vs 0.046 | ✓ |
| P4 random null p | < 0.0001 | 0.0001 | 0.0001 | ✓ |
| P5 controls: harmless flagged / vulnerable flagged | 0 of 13 / 7 of 7 | | | ✓ |

**Verdict: fail.** It is recorded and kept, and no threshold is changed. The candidate is not used as an active rule, and it is not run in shadow by later investigations: a failed lesson stops it (see `apps/api/src/brain/loop/planner.ts`).

## What the numbers do show

| Shown | Not shown |
|---|---|
| On unseen real audited contracts, adding the rule to the active unchecked-call class raises recall on auditor-labelled SWC-104 functions from 1 of 57 to 26 of 57. | The registered bar of recall 0.5 overall and 0.4 in each part. |
| It does so at 2.3 times the precision of a text search, in both parts. | That it is a verified improvement. |
| It does so with no harmless control flagged. | |

The improvement over the active rule is real, but the rule recovers fewer than half of the labelled cases. The registered claim was that it would recover at least half, so the claim fails.

Reviewer cost: 230 flagged functions for 26 true positives, or 8.8 flags per true positive. The text search needs 20.4 flags per true positive and finds 32.

## Post-hoc look at the 31 misses (after grading; never used to change this verdict)

This analysis read unseen-half sources, so any rule built from it must be graded on different, fresh material.

The misses were sorted by a rough text classification of each missed function:

| Category | Misses |
|---|---|
| Unchecked returns of other external calls (swaps, deposits, oracle reads), which the rule deliberately leaves alone | 11 |
| Low-level `.call` / `.send` that the active rule did not flag either | 9 |
| Functions using `safeTransfer`/`safeApprove` that auditors still labelled | 6 |
| Token calls of another shape (wrapped or assigned but unused) | 5 |

The narrow rule does what it was designed to do. Most labelled SWC-104 cases on real code are outside its scope.

## Sentinel

See `sentinel-review.md`.
