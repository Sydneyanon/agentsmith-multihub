# SCOUT-2 PILOT A: post-hoc checks (after the result; they do not change it)

Done after `result-pilot.md`, at TSK's request. PILOT-FAIL stands. These checks are clues for the next pre-registration only.

## 1. Free baseline: flag every function (no tokens)
Every function, modifier and constructor in lybra's 21 in-scope files (264, found by a regex), graded with the same matching rule:

| List | Known locations covered (of 25) | Unmatched places | Per 1,000 lines |
|---|---|---|---|
| Flag every function | 24 | 229 | 74.7 |
| Lens union (4 sweeps) | 21 | ~99 | 32.5 |
| CTRL top 5 | 3 | 2 | ~0.7 |

The sweeps beat the free baseline on noise by about 2.3 times, but the baseline covers more. Much of the sweeps' coverage on
lybra comes from the length of the list. The next pre-registration must include this baseline from the start.

## 2. Why CTRL scored only 3 of 25: an answer-key gap
All five CTRL picks are real H/M findings of the contest:

| CTRL pick | Finding | Graded as |
|---|---|---|
| Configurator `onlyRole` / `checkRole` | H-03 | miss: location L05 has no lines and no functions, so no answer can match it |
| ProtocolRewardsPool `getReward` | M-17 (L12) | hit |
| LybraRETHVault `getAssetPrice` | M-22 | miss: excluded from the key ("no location in the report text") |
| EUSDMiningIncentives `isOtherEarningsClaimable` | L10 | hit |
| LybraGovernance `votingPeriod` | M-16 (L09) | hit |

- By finding, CTRL is 5 of 5 correct.
- The four lens sweeps also flagged H-03 and M-22. Those places are counted as noise in the guard. With them removed, the noise
  is still about 31 per 1,000 lines, so the guard still fails.
- **Fix before the next run:**
  - a known location with no lines and no functions must be refused when the sample is built, or located by hand before the
    freeze;
  - findings excluded for "no location" should be located by hand where the report names the function, as M-22 does.

## 3. Checkers on the existing list
Not run yet. It needs the per-unit universe from `scripts/scout/engines-universe.mts`. It costs no AI tokens, but setting it up
costs some session usage.
