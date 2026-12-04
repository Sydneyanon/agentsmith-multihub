# LX-0002 result: FAIL under the registered rule. Sentinel: confirmed-with-limits

The test was graded once on 2026-12-04 at 17:23 UTC, using the grader frozen at 76be631 and the runner amended in A1 (bb31000, before grading). The raw output is `result.json` and the independent review is `sentinel-review.md`.

| | Part A (unseen run-5 half) | Part B (fresh SolidiFI runs, online) |
|---|---|---|
| Wasted Slither runs (baseline) | 110 | 329 |
| Avoided by the candidate | 35 (32%) ✗ below half | 287 (87%) ✓ |
| Good runs lost | 2 of 110 (1.8%) ✓ | 0 of 21 ✓ |
| Every skip cites experience | ✓ | ✓ |
| Part verdict | **fail** | pass |

**Overall: fail.** It is recorded and kept. The candidate is not used as active selection.

## Learning effect (prereg §6, a metric, not a pass condition)

With no experience, the same policy avoids 0 runs; with the recorded experience it avoids 35 in part A and 287 in part B. Starting part B from an empty table, it avoids 284. Sentinel's caveat applies: an empty table can never skip, so "0 against 35" shows only that the decisions come from experience. It does not show that the learned decisions beat a fixed rule.

## Sentinel limits, recorded as found

- **A rule with no learning does better.** "Skip if the pragma admits no pinned solc" would avoid 87 of 110 in part A with 0 lost. This is a post-hoc calculation by the reviewer, not a graded result. It means the learned policy is not the best simple option.
- **Part A failed on the 0.8 family.** That family holds 67 of the 110 wasted runs, and its development failure rate is 39%, below the 90% threshold. A finer feature is a hypothesis for a new registration on fresh material, never a reason to change this verdict.
- **Duplicate contracts.** 23 unseen rows (16 distinct files) are byte-copies of development contracts, and 10 of the 35 avoided runs are among them. Part A still fails without them.
- **Part B is a weak replication.** SolidiFI is about 50 base contracts copied into 7 folders. The part A experience adds only 3 avoided runs over learning from scratch.
- **Two causes of compile failure.** The candidate's reason text says "(no pinned compiler for it)". That is wrong for 98 part B failures and for both part A losses: the 0.4 files that failed use 0.5-only syntax under a 0.4 pragma. The candidate file is frozen and is not edited; the wording is corrected here.

## What this means

- **Shown:** the Brain's selection can be driven by recorded experience. On unseen contracts that changes decisions and saves runs (35 and 287), with every decision citing its records.
- **Not shown:**
  - that the learned policy beats a simple fixed rule;
  - that it meets the registered bar on real contracts;
  - that it is a security improvement (it is operational only).

**State:** failed. Next: a new registration (LX-0004, fresh unseen material) comparing a fixed compiler-availability rule against learned refinements.
