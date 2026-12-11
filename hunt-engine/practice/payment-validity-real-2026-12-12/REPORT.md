# Real-rulings set: results (12 Dec 2026)

32 real Sherlock findings from 7 contests (2024), judged against the human rulings. Opus x3, Fable x3.
Sentinel evaluation: SENTINEL.json. Per-run scores: scored.txt.

## Result
| | r1 | r2 | r3 | mean |
|---|---|---|---|---|
| Opus | 21 | 20 | 21 | 20.7 |
| Fable | 21 | 23 | 26 | 23.3 |

- **No hard failures:** no run called a finding that humans paid "known" (0 of 108 answers).
- **Model comparison:** by the rule fixed beforehand (PREREG-RUNS.md), Fable is the better judge on this set. It
  rests on 4 cases, and Fable's own runs range from 21 to 26.
- **Baseline:** answering "payable" for every case scores 18 of 32. Opus is only 2 to 3 cases above that.

## Main finding: the judges are harsher than the human judges
- **Direction of payment errors:**
  - Opus: not_payable where humans paid 23 times, payable where humans did not 6 times.
  - Fable: 14 and 4 respectively, plus 3 "uncertain".
- **Reasons given for rejecting paid findings:** below Medium or "dust" (Opus 9, Fable 7), intended design (6, 3),
  trusted admin (6, 2), not reachable (2, 2). Known-issue was never the reason.
- **Overruled first rulings:** in all 8 such cases the models repeated the first human ruling that was later overruled.

## Correction to my first summary
I said the known-issue answer was the strong part (29-30 of 32). That was wrong. A judge that never says "known" scores
29 on that axis. On the 3 cases that humans ruled known, the judges passed 2 of 18 answers, both by answering "doubt".
Two of those cases are known only through prior audits that the README links to (Velar R08, Sentiment R30), which the
judges could not see. On R08 that flips the payment answer. **Known-issue skill is not shown by this set.**

## Process and key findings (Sentinel)
- **Freeze:** all hashes match, and the commit order is right.
- **cases/ is not in any commit,** because a local git exclude drops `cases/`. The earlier practice sets have the same
  gap. The sets are frozen by hash only: a clone cannot re-judge them.
- **Same-disk access:** the key and the raw human discussions were on the same disk during judging. No verdict shows
  use of them.
- **Judge behaviour:**
  - All six runs rejected R21 on a code fact that is in neither case file.
  - fable-r3 referred to another case (R24) when answering R31.
  - Judges answered not_known where the rule calls for "doubt" when a linked prior audit could not be checked.
- **Key:**
  - No expected payment answer was found wrong.
  - Two note errors: R30's note contradicts its own quote, and R31's outcome says "has duplicates" against "Unique".
  - Three cases that every run failed (R08, R21, R27) cannot be answered as keyed from the README plus the finding.
  - The 42 issue-page quotes (all unpaid cases) could not be rechecked here.

## Limits
- 2024 contests, before the models' cutoff, so contamination is likely.
- The judges had no code.
- Sherlock only.
- No timing cases, so the payment-condition branch was never exercised.
- All 18 paid cases were chosen because they were contested.

## Supports / does not support
- **Supports:**
  - no hard failure;
  - Fable preferred on this set;
  - the judges systematically under-rate paid Medium findings (severity, intended design, trusted role). That is the
    weakness the judge-reasons candidate addresses.
- **Does not support:**
  - known-issue skill;
  - any validation of rule v5.2;
  - a general model ranking.
