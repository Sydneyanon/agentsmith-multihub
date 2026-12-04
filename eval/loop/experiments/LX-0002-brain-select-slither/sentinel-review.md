VERDICT: confirmed-with-limits

# LX-0002 Sentinel review (brain-select/slither-compile/c1)

Reviewer: Sentinel (independent, did not build the candidate). Worktree `wt-loop`, branch `claude/brain-loop-1796403043`, HEAD f8de17a.
I ran no Slither, solc, forge or tools-image binary, did not re-run the Part B runner, and used no network. Only node/npx tsx and python were used.
My scripts are in `scratchpad/sentinel2/`: `recompute.py`, `pin.py`, `b04.py` and `fine.py`. The grader re-run output is `scratchpad/sentinel2/rerun.json`.

**Bottom line.** The recorded verdict is correct and was honestly obtained.

| Part | Verdict | Wasted runs avoided | Successful runs lost |
|---|---|---|---|
| A | fail | 35 of 110 | 2 of 110 |
| B | pass | 287 of 329 | 0 of 21 |
| Overall | **fail** | | |

The limits below are about how much Part B's pass and the "learning effect" prove. They do not change the verdict.

## 1. Integrity

- **Hashes.** All 7 working-tree sha256 values match `prereg.json`. For `run-solidifi-slither.ts` and `selection-learning.test.ts`, the match is against A1's two replacement hashes (`1764602e…`, `c82f6416…`).
- **History.**
  - At 76be631 the two files that A1 later replaced hash to the original prereg values (`65c9c92f…`, `b6695d3e…`).
  - The grader, the candidate and prereg.md are byte-identical at 76be631, at bb31000 and at HEAD.
  - From bb31000 to HEAD, no frozen file is changed: the later commits only add loop/planner/UI files.
  - `git status` shows no uncommitted change to any frozen file.
  - Both commits are on `origin/claude/brain-loop-1796403043`. I could not check the push time without network.
- **Timeline** (commit times and file mtimes):

| Time | Event |
|---|---|
| 17:04:16 | Registration commit 76be631 |
| 17:04:30 | Void run written |
| 17:05:34 | A1 commit bb31000 |
| 17:20:29 | Real Part B outcomes written |
| 17:23:03 | Grader result written |

  A1 is therefore dated before grading and before any real outcome existed.
- **What A1 changed** (`git diff 76be631 bb31000`): exactly 3 files.
  - The runner gained 2 lines: `await import(".../tool-host/register.js")`, and an exit on `tool_unavailable`.
  - A regression test was added.
  - `amendment-A1.md` was added.
  - The hypothesis, candidate, thresholds, grader, metric, pass rule, material and order are untouched. The grader hash is unchanged.
  - The stop-on-`tool_unavailable` rule only affects infrastructure failures. The final outcomes file has 0 `other` rows, so it did not matter.
- **Void run.** 350 of 350 rows are `ok:false, code:tool_unavailable`, with the same ids and sha256 in the same order as the real run. It carried no outcome information to peek at.
  - One thing to note: the runner is resumable and keeps old rows with a matching sha. If the void file had been reused as the output, all 350 void rows would have survived. They did not: the real file has 0 `tool_unavailable` rows, and its log has 350 lines, all of them `ran` or `compile_failed`.
- **A1 is legitimate.**

## 2. Re-run of the frozen grader and independent recomputation

- **Re-run.** `npx tsx eval/loop/grade-selection.ts run5-all.json flat-index.json solidifi-slither.json` exits with code 0. Its output is **byte-identical** to `LX-0002-result.json` (checked with `cmp`).
- **Independent Python** (my own pragma parser, split, learner, online loop and grader):
  - Inputs: all 466 flat sources pass their hash check, and run5 sha256 equals flat sha256 for all 466.
  - The split gives 246 dev and 220 unseen contracts. Their entries (209 and 188) do not overlap.
  - Truth over all contracts: 241 `compile_failed`, 224 `ran`, and 1 `other` (`output_invalid`, in dev, excluded).
  - Learned table (runs, failed): 0.4 (8, 4), 0.5 (23, 23), 0.6 (27, 27), 0.7 (15, 10), 0.8 (171, 66), none (1, 1). This is 245 records, plus the 1 `other` = 246.
  - **Part A:** 220 contracts, 110 wasted, **35 avoided**, 110 successful, **2 lost**.
    - 35 × 2 = 70 < 110, so the half rule fails. The 2% rule passes (2 × 50 = 100 ≤ 110). Citations pass. Result: **fail**.
  - **Part B:** 350 files, 329 wasted, **287 avoided**, 21 successful, **0 lost**, 63 records learned. Result: **pass**.
  - **Overall: fail.**
  - Per-decision comparison with the grader: 0 mismatches in Part A (decision, family and truth) and 0 in Part B.
  - With no experience: Part A avoids 0. Part B starting from empty avoids 284 and loses 0; it first abstains at index 5, on family 0.5.

## 3. Split and leakage

- **Split.** `half()` matches the preregistration: the first hex digit of sha256(entry) ≤ 7 is dev, 8 to f is unseen. It is identical to `scripts/brain-cycle/experiments.ts` `half` (the Stage 3 split).
- **Duplicates.**
  - 23 unseen rows (16 distinct sha256) also appear byte-identical in the dev experience.
  - By family and truth: 0.8 ran 11, 0.5 failed 8, 0.6 failed 2, 0.8 failed 1, 0.7 ran 1.
  - So 10 of the 35 avoided runs are exact copies of dev contracts.
  - Without them, Part A would be at most 25 avoided of 99 wasted, which is still a fail. Duplication flatters the result a little and does not change the verdict.
  - Within the unseen half, there are 211 distinct sha256 across 220 rows.
  - No Part B file's sha256 appears in run5.
- **Pragma from source text only.**
  - `pragmaFamily` reads only the first `pragma solidity …;` in the flattened source.
  - The grader feeds it hash-verified file text and never reads run5's `compiler` field.
  - Small caveats: only the first pragma is used, a pragma inside a comment would match, and the "lowest admitted" rule assigns `>=0.6.2` to 0.6 even though such a file compiles with 0.8.33.
- **Online learning.**
  - Part B learns only from runs it chose: in `partB`, `exp.push` happens only when the decision is `select`.
  - My independent loop reproduces every decision.
  - Abstentions add nothing. 63 records were learned: all 63 files in the 0.4 family. Family 0.5 was abstained from the start, because Part A had 23 of 23 failures.

## 4. Validity of the truth label

- **Truth is "compile_failed", whatever the cause, not "no pinned solc".**
  - `runSlither` tries the highest pinned solc that the pragma allows, then the lower ones.
  - Part B outcomes against whether the pragma admits a pinned solc (pinned: 0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30, 0.8.33):

| Pragma admits a pinned solc? | Outcome | Files |
|---|---|---|
| No | compile_failed | 231 |
| Yes | ran | 21 |
| Yes | compile_failed | **98** |

  - The 98 split into two groups:
    - 42 files in the 0.4 family, with `>=0.4.2x <0.6.0` pragmas. Their pragmas admit 0.4.26.
    - 56 files in the 0.5 family whose pragmas have no upper bound: `>=0.5.1` (14), `>=0.5.11` (35), `>=0.5.9` (7). These pragmas admit 0.8.x and fail on breaking changes between 0.5 and 0.8.
  - **The spot-check premise is therefore only partly true.** Every file with no pinned solc failed (231 of 231). But 98 failures had a pinned solc available.
  - This is consistent with the preregistration, which defines a wasted run as any `compile_failed`. It does make the candidate's reason text, "(no pinned compiler for it)", wrong for those cases.
  - The text is also wrong for the 2 Part A losses: family 0.6, pragma `>=0.6.2`, which actually ran on 0.8.33.
- **Why 42 failed and 21 ran in the 0.4 family of Part B:**
  - These are 9 base contracts, each copied into all 7 bug folders.
  - Every one of the 42 failures contains syntax that only exists in 0.5: `address payable`, `calldata`, `.call.value(..)(..)` or `(bool x, )`. None of the 21 that ran contains any of it: the split is 42/42 against 0/21.
  - Pattern of the failures:
    - In the Re-entrancy, TOD, Unhandled-Exceptions and tx.origin folders, all 9 base contracts fail: 36 files. The injected bug snippets are written in 0.5 syntax.
    - Bases 13 and 41 fail in every folder. Their base code is already 0.5.
    - Together that is 36 + 6 = 42.
  - The only solc their pragma admits is 0.4.26, which rejects that syntax. So the failures are genuine compile errors of 0.5 code under 0.4.26, not a harness artefact.
  - **Consequence for the candidate:** family 0.4 is a 33% failure rate, which correctly stays below the 90% threshold. The policy keeps running these files, and the 42 failures remain unavoided.

## 5. The learning effect: what it does and does not show

- **The "0 vs 35" figure holds by construction.**
  - An empty table can never abstain, so "no experience avoided 0" is guaranteed, not measured.
  - The figure does show that each abstention depends on, and cites, recorded outcomes: the mechanism is real and traceable.
  - It does not show that recorded experience beats a non-learned alternative.
- **A static rule known in advance does much better.** "Skip when the pragma admits no pinned solc" needs only the source text plus the image manifest, with no experience at all. On the Part A unseen half it would avoid **87 of 110** wasted runs and lose **0**.
  - This is my own post-hoc calculation on the unseen half, not a graded result.
  - It means the learned family table underperforms knowledge the system already has.
- **Part B's pass is weak replication.**
  - SolidiFI is about 50 base contracts copied into 7 folders. 287 of the 287 avoided runs are from family 0.5, which has almost no variety within it.
  - Part A's experience adds only **3** avoided runs over starting from empty (287 against 284).
  - So Part B mostly shows that a ≥3-observation, 90% threshold saturates quickly on a homogeneous corpus. It does not show transfer of the Part A experience.
  - Its 0 losses rest on 21 successes, so the 2% rule there tolerates 0 losses, and that bar was met.
- **What the experiment does not measure:**
  - Time or cost saved.
  - The value of the findings lost when a successful run is skipped.
  - Whether the policy ever recovers. Once a family is abstained, it is never re-tried, so adding solc 0.5 or 0.6 to the image would never be learned. This lock-in is untested.
  - Generalisation beyond the six coarse families. Families that rarely or never appear in the data (`none`, other `unknown` cases) are not exercised.

## 6. Failure analysis: why Part A failed

- **Family 0.8 dominates.** 67 of the 110 wasted runs are in 0.8, against 100 that ran. The 0.8 records in dev show a 39% failure rate (66 of 171), so the policy correctly never abstains on 0.8, and those 67 failures can never be avoided at this granularity.
  - Of the 67: 52 have exact pins with no pinned solc (`0.8.17`, `0.8.19`, `0.8.25`, `=0.8.21` and so on). 15 admit a pinned solc and still failed; some are exact `0.8.30` or `^0.8.27`, which hit real compile errors.
  - The other unavoided failures: 0.7 (5), 0.4 (1) and `none` (2).
- **The half rule needed 55 avoided; the policy got 35.** Families 0.5 and 0.6 are close to fully avoided (35 of 35 failures). Everything else is untouched.
- **Hypothesis for a NEW registration only** (not a reason to revisit this verdict; my exploratory checks touched this unseen half, so a new experiment must use fresh material):
  - A finer feature would likely fix it. One candidate is (major.minor, exact pin or range). Another is "the pragma admits at least one pinned solc", taken from the image manifest and learned or combined with the family table.
  - Post-hoc on this same unseen half:

| Feature | Avoided | Lost | Passes the 2% rule? |
|---|---|---|---|
| Learned (family, exact/range) | 91 of 110 | 6 of 110 | No |
| Static "admits a pinned solc" rule | 87 of 110 | 0 of 110 | Yes |

  - The losses of the first feature come from exact pins of a version that is pinned, such as `0.8.28`.
  - The new registration should also fix the reason text so it states only what the records show, and should add re-exploration so abstention does not lock in.

## Limits of this review

- I could not check the remote push time of 76be631 without network.
- I did not run the vitest suite; I was restricted to tsx, node and python.
- I did not inspect the internals of the Slither runner beyond `cells.ts` and `slither.ts` solc selection.
- I took the Part B outcomes as recorded. I cross-checked them against the run log (350 consistent lines) and against source syntax (the 0.4 split above), but did not re-execute them.

## Possible memory items

None.
