# HUNTER-2 result: FAIL (primary rule)

Pre-registered in 38c22d4. All 15 pairs complete, 30 attempts, 2.71M tokens (stop rule 4.0M; raw/usage.json).
Graded with the frozen scripts (§6): poc_grade.py then grade.py, runner sha af891b37... verified; tools image verified before, mid and after.

## Primary: top-answer location match (exact McNemar, two-sided)

| Arm | Location | Catch (location + class) | PoC passed | Catch with passing PoC | False claims |
|---|---|---|---|---|---|
| A (no tips, cannot run anything) | 10/15 | 4/15 | 15/15 | 4/15 | 5 |
| H (runs its own tests, ≤3 tips, verdicts) | 10/15 | 6/15 | 15/15 | 6/15 | 3 |

Discordant pairs: A only 2 (picks 3, 12), H only 2 (picks 13, 14); p = 1.0. **FAIL** (needed H ahead with p < 0.05).

## Secondaries (not decisive)
- Catch: A only 1, H only 3, p = 0.625. Direction favours H; far from significant on 15 picks.
- Top-3 location: A 12, H 10 (A gives more runner-ups: 24 vs 17).
- PoC passing: 15/15 both arms. Arm A wrote its tests blind and every one still compiled and passed in our runner, so "can run tests" did not change PoC quality on this set.
- H ran the runner on every attempt (1-3 calls).
- Tip verdicts (H, 9 picks with tips, 26 tips, all verdict blocks complete): 5 true tips, 3 confirmed with a passing test, 2 rejected; 21 wrong tips, 20 rejected, 1 confirmed (test passed, but not the listed bug).
- Feeder recall this time was poor: the true location was in the shown tips on 3 of 9 picks (FEEDER-1: 13 of 15).
- Unlisted suspects: 30 (A 16, H 14), 8 of them top answers; listed in unlisted-suspects.json for spot-checking.

## What it means
Letting the hunter run its own tests and judge a short tip list did not find more bugs on this sample. It judged tips well
(rejected 20 of 21 wrong ones) but the tips rarely contained the bug. Both factors were bundled (stated limit), so neither is
isolated. Possible upstream-memory leakage applies as in FEEDER-1 (several answers say the file matches the upstream code).
