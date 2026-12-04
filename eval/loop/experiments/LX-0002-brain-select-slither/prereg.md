# LX-0002: the Brain learns from experience when Slither cannot run

Registered on 2026-12-04, before grading. Once pushed, this file is never edited. Amendments and the result go in new files here.

## 1. Problem (documented weakness)

The Brain selects Slither for every Solidity file. In the overnight run, 241 of the 466 recovered contracts had a Slither result of `compile_failed`. That is 52% wasted runs with no analysis (`run5-all.json`).

The Brain keeps no record of this outcome, and nothing it decides later depends on it. As a result, the same failure repeats on every new contract of the same kind.

## 2. Hypothesis

The Brain can learn this from its own experience records. Each past Slither outcome is stored with the contract's pragma family. That record then lets the Brain do two things on new contracts:

- skip at least half of the runs that would fail;
- lose at most 2% of the runs that would have worked.

Every skip must cite the records it relied on.

## 3. Candidate and baseline

- **Candidate:** `apps/api/src/brain/loop/selection-learning.ts` (`brain-select/slither-compile/c1`).
  - It abstains only when a family has at least 3 past runs and at least 90% of them failed to compile.
  - An unknown family is always tried.
  - The thresholds were set from first principles before any split was examined. They are frozen.
- **Frozen baseline:** Slither is selected for every file, as the Brain does today.
- The Brain's active selection is not changed.

## 4. Material

### Part A (primary, static)

The data is the overnight run-5 records. They are split by the first hex digit of `sha256(entry id)`: 0 to 7 is development, 8 to f is unseen. This is the Stage 3 split.

- The experience comes from the development half only.
- Decisions are graded on the unseen half.

### Part B (replication, online, fresh outcomes)

This part uses every SolidiFI buggy contract (seven folders), in a fixed order. They are run now through the sandboxed Slither runner (`eval/loop/run-solidifi-slither.ts`), with no labels read.

- The policy starts from the Part A experience.
- It learns only from the runs it chose to make.

### Contamination risk, declared

- The author knew the totals from the overnight run: 241 compile failures, and the image has no solc 0.5.x. The author had not seen any per-family breakdown of the unseen half.
- Most SolidiFI files use `^0.5.x` pragmas (counted, not read), so the author expects many failures in Part B.

What is tested is not whether the failures exist. It is whether a policy that knows nothing but its records avoids them without losing good runs, and cites why.

## 5. Metric and pass rule (frozen in `selection-learning.ts` `gradeSelection` and `eval/loop/grade-selection.ts`)

A wasted run is a Slither result of `compile_failed`. Other failures are excluded.

A part passes when all four of these hold:

1. at least 30 wasted runs;
2. at least half of them avoided;
3. successful runs lost are at most 2% of successful runs;
4. every abstention cites at least one experience record.

The part is `insufficient` below 30 wasted runs.

| Overall verdict | When |
|---|---|
| `pass` | A and B both pass |
| `fail` | either part fails |
| `insufficient` | otherwise |

## 6. Proof the Brain learned

The same decisions are made with no experience at all, using an empty table. On the same contracts this must avoid 0 wasted runs.

The measured difference between the empty table and the learned table is the learning effect. It is reported as a metric, not as an extra pass condition.

## 7. Cost model

Everything runs offline in the local sandbox, with no API spend. Part B adds one Slither run per SolidiFI file. Each run is capped at the runner's existing time limit.

## 8. Review and promotion

- Sentinel review: the same as LX-0001.
- No promotion. A pass makes the policy `awaiting human approval`. It does not change the Brain's active selection until the owner decides.
- Fail and insufficient results are kept.
