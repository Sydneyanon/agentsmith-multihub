# LX-0001: structural-time/c1, a time-manipulation rule for the structural engine

Registered 2026-12-04, before grading. This file is never edited after it is pushed; amendments and the result are new files here.

## 1. Problem (documented weakness)

The structural engine has no time-manipulation (SWC-116) rule at all: `analyzeSources` never emits class `time-manipulation`.
Slither's `timestamp` detector exists but is unmapped in `SLITHER_DETECTOR_CLASS`, so no engine reports the class.
Evidence: the overnight five-engine run on 466 recovered contracts (`docs/research-runs/brain-overnight-2026-12-04`) and the Stage 3 E-C2 result (`insufficient`).
The Slither repair (class map) is blocked separately: grading it needs solc 0.5.x, which the tools image does not have (owner decision).

## 2. Hypothesis

A narrow structural rule raises a time-manipulation finding when the block timestamp is used with `==` (exact-time trigger) or `%` (chance) in a public, state-changing function.
This rule finds injected timestamp-dependency bugs at their exact location, stays quiet on the same contracts without the injection, and beats a keyword baseline.

## 3. Candidate and baseline

- **Candidate:** `apps/api/src/engine/candidates/structural-time-c1.ts` (`structural-time/c1`). It is a separate module that the active analyzer never calls.
- **Frozen baseline:** the active structural analyzer (`analyzeSources`) as it is at this commit, counted from its real output.
- **Null N1 (keyword):** every line of a public, state-changing function that mentions `block.timestamp` or `now`.

## 4. Development material (already used, never graded)

The library development half: 5 time-manipulation versions and 92 other-class versions.
- The candidate found 1 of 5. The other four are deadline-style uses, which the rule deliberately leaves alone.
- It raised nothing on 7 fixed versions.
- It raised on 2 other-class vulnerable versions.

This run is recorded in `dev-run.json` here. The rule was not changed after it.

## 5. Unseen evaluation material

SolidiFI-benchmark, commit `72ab2fc54b3f69f86692bbbd327b42659fb73612`, `buggy_contracts/Timestamp-Dependency/buggy_1..50.sol` with `BugLog_1..50.csv`.
It is reserved in `eval/exposure.json`. Its snippets, labels and `results/` have not been opened.

- **Pairs.** Each buggy file plus a rebuilt original, made by deleting exactly the logged line ranges (`removeInjected`).
- **Contamination risk, declared:**
  - The SWC-116 description and the general style of SolidiFI's published snippets were in the author's prior knowledge before the rule was written.
  - The rule was written from SWC-116, not from those snippets.
  - This lowers the evidential weight of a pass. A pass here is evidence on injected bugs, not on real-world code.

## 6. Metric and pass rule (frozen in `eval/loop/grade-structural-time.ts`)

Lines are counted once each.

| Outcome | Condition |
|---|---|
| Insufficient | Fewer than 30 evaluable pairs. |
| Pass | All six checks below hold. |
| Fail | Any check fails. |

The six checks:
1. At least 30 evaluable pairs.
2. Detected pairs (a candidate line inside an injected range) are at least half of the evaluable pairs.
3. Pairs where the rebuilt original raises anything are at most 10%.
4. Location precision is at least 0.8 (candidate lines inside injected ranges divided by all candidate lines in the buggy files).
5. It detects more pairs than the baseline.
6. Its net score (detected minus false-alarm pairs) beats N1's net score.

## 7. Cost model

The run is offline and local, with no API spend. The rule is a pure parse with one pass per file.

## 8. Review and promotion

- **Sentinel.** A fresh independent reviewer gets the frozen files, this registration and the raw result, but not the author's reasoning. Automated checks recompute the hashes and the decision from the raw rows.
- **Promotion.** None automatic. A pass makes the candidate `awaiting human approval`; the active analyzer stays unchanged until the owner decides.
- **Records.** Fail and insufficient results are recorded and kept.
