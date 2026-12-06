# FEEDER-1 result

The run followed the frozen prereg (commit 0e381bd). All 15 pairs (30 attempts) completed, using about 2.76M sub-agent tokens, under the 3M stop rule. The grader is `scripts/grade.py`, unchanged, and its output is in `result.json`. The tools image passed verify before, mid-run and after (`raw/tools-image-verify-*.txt`).

## Primary metric: top answer at the right location

| Arm | Location match | Catch (location + class) | PoC passed |
|---|---|---|---|
| A (no tips) | **9/15** | 5/15 | 14/15 |
| T (engine tips) | **7/15** | 4/15 | 14/15 (14-T did not compile) |

McNemar test (paired): A-only 2, T-only 0, both 7, neither 6. Exact two-sided p = 0.5.

**Verdict: FAIL.** The tips did not help. T came out slightly worse, but the difference is not significant.

Secondary measures:

| Measure | A-only | T-only | p |
|---|---|---|---|
| Catch | 2 | 1 | 1.0 |
| Right location among the top answer and runner-ups | 1 | 1 | 1.0 |
| Catch among the top answer and runner-ups | 1 | 2 | 1.0 |

## Feeder recall

The true location appeared in the shown tips on 13 of 15 picks. On 7 of those it was the top-ranked tip. Pick 4 had no tips, and pick 3's tips missed it.

## What the numbers say

1. **The engines are good at pointing at the right place. The proof-writer doesn't use that.** On picks 5, 6 and 9 the true location was tip #1, yet both arms missed it.
2. **Long tip lists hurt.** On picks 7 (15 tips) and 14 (8 tips), A found the location and T didn't, because T followed a different tip.
3. **Without tips, the proof-writer found 9/15 locations.** That is better than the pilot's 7/15 on a different sample.
4. **Possible upstream-code leakage again.** Several answers say they compared the file with upstream code from memory.

## Deviations, recorded honestly

- 07-T ran a small Python model of the lockup logic. TASK.md forbids compilers and forge; this was neither, but it is a use of tools beyond reading. The answer is kept as given.
- 14-T's PoC did not compile. Its location was wrong anyway.
- Token counts come from the harness usage figures and are approximate.

## Next step (not part of this experiment)

The useful signal is "tip #1 is often right, but the answer ignores it". The next design should be pre-registered separately. In it, the feeder gives a short ranked list (3 tips at most), and the proof-writer must check each tip and accept or reject it in writing before giving its own pick.
