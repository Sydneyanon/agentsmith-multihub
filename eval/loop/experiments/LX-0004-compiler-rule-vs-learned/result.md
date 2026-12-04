# LX-0004 result: FAIL. The learned policies do not beat the fixed rule

Graded once on 2026-12-04, from 19:09 UTC, using the grader frozen at registration commit 8cb6798. Slither ran only through the sandboxed runner on the verified tools image. The pinned compilers were 0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30 and 0.8.33. Raw output is in `result.json`, one row per file. The runner raised no `tool_unavailable`.

Material: every self-contained (no `import`) label-named source file in the DAppSCAN unseen half. There were **94** such files, fewer than the 200 cap, so all were graded. 56 failed to compile (wasted runs) and 38 ran (good runs).

| Policy | Wasted runs avoided (of 56) | Good runs lost (of 38) |
|---|---|---|
| B: always run | 0 | 0 |
| **R0: fixed compiler-availability rule** | **52** | **0** |
| L1: learned LX-0002 policy (EXP-0002) | 37 | 0 |
| L2: R0, then L1 | 53 | 0 |

The registered rule asked whether a learned policy avoids at least `max(3, ceil(0.1 × 56))` = 6 more wasted runs than R0, losing at most `max(1, floor(0.02 × 38))` = 1 more good run.

- **L1:** avoids 15 fewer runs than R0. It does not beat it.
- **L2:** avoids 1 more run than R0. It does not beat it.

**Verdict: fail.** The learned table does not earn its complexity over the fixed rule on fresh real contracts.

## What is learned and applied

A `policy-lesson` (EXP-0004) is written to loop memory with `use: R0` and the pinned compiler list. The Brain's development planner then decides Slither selection with R0, citing EXP-0004. The LX-0002 learned policy is no longer used alone, and each plan records that it was avoided and why.

This is an operational efficiency lesson, not a security improvement. Production engine selection is unchanged.

## Limits

- Only self-contained files were graded. Files with imports fail for a different reason, missing dependencies, which none of these policies addresses.
- R0 still wastes 4 runs. Those files pass the pragma test but fail to compile for other reasons, such as 0.5-only syntax under a 0.4 pragma, as LX-0002's Sentinel review noted.

## Sentinel

See `sentinel-review.md`.
