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

## 3. Checkers on the existing list (run after the result; no AI tokens)
- Run on lybra with `scripts/scout/scout2-checkers.mts`:
  - Slither on all 21 in-scope files;
  - fuzz rules (Medusa) on 14 contracts, only R16 and R18 bound.
- Raw output: 2,082 signals (634 confirm, 39 kill). Output is in the scratch folder: `scout2-work/chk-pilot/`.
- Tags on the 129 union places, from `grade2.py` with the checkers dir:

| Tag | Places | Real (match a known location) | Unmatched |
|---|---|---|---|
| confirm | 31 | 13 (42%) | 18 |
| no signal | 95 | 17 (18%) | 78 |
| kill | 3 | 0 | 3 |
| **total** | **129** | **30** | **99** |

Each place gets exactly one tag (`scout2_lib.tag_entries`: confirm wins over kill). `grade2.py`'s summary counts "not
confirm" as 98, which is no signal (95) plus kill (3). An earlier version of this table showed that 98 as a separate row next
to kill, so its rows added up to 132; corrected here (TSK, 7 Dec).

- **Confirm doubles the share of real places**: 42% against a 23% base rate, Fisher one-sided p = 0.006.
- **Confirm still misses 17 of the 30 real places.** As a filter (keep only confirmed places) it would drop more than half the
  real bugs, so it works as a ranking signal, not a cut.
- **Kill is right but rare.** It removes only 3 unmatched places. Noise becomes about 31.5 per 1,000 lines, still above the
  ceiling of 30.
- **Clue for the next pre-registration (TSK, 7 Dec):** use the checkers to order the list (confirmed first), never to delete from
  it. Score real bugs in the top 10, 25 and 50 of the ordered list, against a random list and the engines' list of the same size.
