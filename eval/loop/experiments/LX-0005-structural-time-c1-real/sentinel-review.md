Verdict: confirmed-with-limits. The recorded FAIL is correct, reproduces exactly, and is robust: all five checks fail. It was also largely known before grading.

# Sentinel review: LX-0005 (structural-time/c1 on DAppSCAN)

Reviewed 2026-12-04 by Sentinel, an independent reviewer. I did not read `result.md`.

## 1. Hashes and order

- All 11 files in `prereg.json` hash to the recorded sha256 at `8cb6798`, at HEAD `150199b` and in the working tree.
- `structural-time-c1.ts` has the same hash as in LX-0001's prereg.json. The parser and lexer, which LX-0001 did not pin, have not changed since LX-0001 was registered (`76be631`). The rule is therefore byte-identical and behaves identically.
- The order is correct:
  - Registration was committed at 19:05:20 and pushed at 19:05:23.
  - Unseen DAppSCAN labels appear from 19:05:32, and unseen sources from 19:07:19.
  - Results were committed at 19:10:01.

## 2. Reproduction

- I re-ran the frozen command. The output (`scratchpad/sentinel-116.json`) is byte-identical to `result.json`.
- The dev half matches `dev-run.json` in every number. The one exception is the experiment label: it reads `"LX-0003"` in the stored file and `"LX-0005"` from the frozen grader. That file came from an earlier, uncommitted grader version that used different experiment numbers.

## 3. Verdict, recomputed

The material is large enough: 27 positives, against a minimum of 15.

| Check | Values | Result |
|---|---|---|
| C1 | Recall 0/27 (needs ≥ 0.5) | fail |
| C2 | Precision 0/1 = 0, below the text null's 0.036. The bootstrap is undefined. | fail |
| C3 | Random-null p = 1 | fail |
| C4 | 8 of 15 harmless controls flagged (allowed ≤ 2) | fail |
| C5 | Recall 0, not above the active analyzer's 0 | fail |

The verdict is **fail**, as recorded.

## 4. Grader correctness

- **Split, part rule, random null, bootstrap.** These are as reviewed for LX-0006 and are correct.
- **Lost SWC-116 labels.** Some labels never become positive units:
  - Two label entries use a full-width comma (`L61、68、76、162、173、180` in Etherparty `Crowdfund`, and `L116、145、295` in iExec `Crowdsale`). `labelLines` drops them.
  - One entry has no line number.
  - Four entries fall inside modifiers, which are not units. They are AMO `L132`, BsktEthLPPool `L400, L417`, ProjectKudos `L331,332` and iExec `L69`.

  The true positive count is a little higher than 27. That cannot rescue a candidate that flags 1 function in total.
- **Comment stripping.** The text null has a comment-stripping bug. `/* */` is removed before `//`, so a `/*` inside a line comment hides code. In CryptoBatz, lines 53–500 are blind, and the labelled `rollStartIndex` (`block.timestamp` at line 359) shows as text=0. A correct stripper changes 4 units: text null recall 0.89 → 0.93, precision 0.036 → 0.037. Every check still fails.
- **Spot checks.** I looked at all 27 positives, each at its labelled function. Almost all are:
  - deadline and period comparisons with `<`, `>=` or `<=` (Mate orders, AMO sale start and end, RLC unlock, ROSCA, Sliced, Bollystake);
  - timestamp reads and stores (`getBlockTimestamp`, `lastTimeRewardApplicable`, fee accrual);
  - swap deadlines (`block.timestamp + 120` in Fundum and Mate).

  None uses `==` or `%` on the timestamp in a reachable state-changing function, so the candidate's silence matches its own definition.

  Two positives do not mention the timestamp at all. Fei `GovernorAlpha.votingPeriod` is a block-count constant. OmiseGo `setupStartStandardExitData` has no timestamp in the function. These are label noise.
- **The one false positive.** It is RCN `NanoLoanEngine.cosign`, line 287: `(loan.dueTime - loan.duesIn) == block.timestamp`. This is an exact-time `==` test, exactly what the rule targets. It is unlabelled, and is closer to a "same block as lending" guard, like the harmless controls.

## 5. Leakage and contamination

- **C4 was known to fail before grading.** The controls do not depend on the unseen half, and the prereg says so openly (§4).
- **Recall 0 was expected.** The dev half also had recall 0/26.
- **No tuning toward a verdict.** The rule is byte-identical to LX-0001, and its definition predates DAppSCAN. Nothing in the unseen half could have influenced it.
- **Same project in both halves.** The overlap noted for LX-0006 applies here too. For example, the two QuillAudits vesting contracts are near-copies. With a candidate that flags nothing, it has no effect.

## 6. Limits a reader must know

- **A record, not a test.** The prereg predicted fail, and one of five checks (C4) was settled before grading. The informative content is that real SWC-116 labels in DAppSCAN are almost never `==`/`%` uses, and that the rule's design excludes nearly all of them. A fail here says the rule does not match how auditors use SWC-116. It does not say the rule mis-detects what it targets.
- **The text null is not a fair "detector" either.** Its precision is 0.036, so the fail does not mean a text search is useful.
- **Controls.** 8 of 15 harmless `==`/`%` controls are flagged, all as designed (`==` and `%` in reachable functions). C4 measures the rule's definition, not a bug.
- **Grader issues.** The full-width-comma labels, modifier labels and comment-stripping bug slightly understate positives and the text null. They do not affect the verdict.
