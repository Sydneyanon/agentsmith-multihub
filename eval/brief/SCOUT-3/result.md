# SCOUT-3: result (graded on TSK's word, 7 Dec 2026)

**Verdict: FAIL.** Graded by the frozen `grade3.py` (all `prereg.json` hashes checked, none changed) on the 2 complete batches
(TSK stopped after batch 2: §8 stop rule). Projects: pooltogether, amphor, numoen, cap, real-wagmi, party; 43 graded locations.
Batches 3-4 not run. The full output is `result.json`.

## Primary (N = 10, Holm, family alpha 0.05)
| Test | SWEEP | Baseline | p | Passes |
|---|---|---|---|---|
| T_ENG vs ENGINES (4 projects, 31 locations; amphor and pooltogether have no engine places) | 9 | 14 | 0.95 (b=9, c=4) | no, wrong direction |
| T_RND vs RANDOM (Monte Carlo, 10,000 draws) | 13 | mean 8.7 (95% at 14) | 0.105 | no (needs ≤ 0.025) |

## Secondary (no decision)
| N | SWEEP vs ENGINES | SWEEP vs RANDOM (MC) | SWEEP vs SWEEP_RAW (unsorted) |
|---|---|---|---|
| 10 | 9 vs 14, p 0.95 | 13 vs 8.7, p 0.105 | 13 vs 13 |
| 25 | 21 vs 18, p 0.25 | 27 vs 18.6, p 0.006 | 27 vs 24, p 0.125 |
| 50 | 25 vs 18, p 0.020 | 36 vs 29.6, p 0.006 | 36 vs 36 |

- Whole SWEEP list: 41 of 43 locations (flag every function: 43 of 43). Noise median 18.4 unmatched places per 1,000 lines (limit 30).
- Checker tags on SWEEP places: confirm 9 true / 34 unmatched; no-signal 49 / 241; kill 0 / 1. Fisher p for confirm 0.32: confirm
  does not pick out real bugs. amphor and pooltogether got no confirm tags at all.
- Most of the engines' lead at N = 10 is real-wagmi: engines 9, SWEEP 3 (unsorted SWEEP 6).
- Projects sign test at N = 25: 1 SWEEP ahead, 1 engines ahead, 2 tied.
- Tokens: 858,624 for 6 sweeps; cap 200,577 (over 200k, flagged; cap's sweep skimmed the storage helper files).

## Reading
- The plain sweep finds almost every known location somewhere in its list, with tolerable noise. Its weakness is order: its top 10
  is not reliably better than random, and on these projects it is worse than the engines' top 10.
- Sorting by the free checkers did not help at N = 10 (13 vs 13) and confirm tags do not predict real bugs.
- From N = 25 on, the sweep beats random clearly and edges past the engines; that is a secondary signal, not a pass.
- Limits: 6 projects, 43 locations, low power; dev data from 2023-25 public contests, so recall cannot be ruled out.
- Status: BUILT and CONNECTED; not VALIDATED.
