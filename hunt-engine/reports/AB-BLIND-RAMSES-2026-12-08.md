# Blind A/B on Ramses (2026-12-08, Sydney UTC+11)

Arms: **a** = old stages only (`ab-a-old-20261208-110710`, 11:07 to 12:08:33). **b** = old stages plus the six new ones (`ab-b-new-20261208-110730`, 11:07 to 12:07:38).
Harness: `examples/ramses-blind-harness`, which has no H-SKIP, no bug hints, and properties written only from the docs, the library and the money map. The money map was on in both arms. The two arms got the same total budget (42 min). Data comes from `tools/collect_ab.py` and the run logs.

**Caveats (read first)**
- The blind-harness author had already seen SCOUT-5's summary of M-01 and M-02. It is "blind" only in that no hint, constant or sequence is encoded.
- The fork_diff partial-port heuristic was designed by someone who already knew M-02 exists. Treat its M-02 hit as a possible overfit until it is tested on another target.
- Both arms ran over the 45-min cap: arm a took about 61 min and arm b about 60 min. The extra time came from Echidna shrinking and repro compiles.
- Halmos: the library-link workaround was applied, but the stage-3 slice (45 s) ran out while it was still compiling (319 files), so 0 checks ran in both arms. On a side copy the same workaround gets through setUp, and 5 of 7 checks pass before a 600 s timeout.
- Arm b's in-engine repro step failed when solc was killed (SIGKILL, out of memory while the arms ran in parallel). I reran it offline (`logs/stage4-repro-rerun.log`): 18 repros FAILED, which means the break reproduced, and 4 passed.
- time_adversary's 4 failing tests were missed by the old FAIL-line parser. That parser is now fixed, and the result was re-parsed offline into 1 lead (fee_split, M-02).

## Per tool

| tool | arm a ran? | a fuzz s | a M-01 | a M-02 | arm b ran? | b fuzz s | b M-01 | b M-02 |
|---|---|---|---|---|---|---|---|---|
| Foundry invariant short | yes | 599 | yes | yes | yes | 428 | no | yes |
| Foundry invariant long | yes | 932 | yes | yes | yes | 606 | yes | yes |
| Medusa short | yes | 569 | yes | yes | yes | 337 | yes | yes |
| Medusa long | yes | 647 | no | yes | yes | 556 | yes | yes |
| Echidna short | yes (predeployed libs) | ~575 (11:15:50-11:25:25, includes shrinking) | yes | yes | yes | ~535 (11:17:35-11:26:30) | yes | yes |
| Echidna long | yes | ~995 (11:31:13-11:47:48) | yes | yes | yes | ~531 (11:37:07-11:45:58) | yes | yes |
| ItyFuzz | yes | 118 | no | no | yes | 42 | no | no |
| Halmos | no: timed out while compiling | 0 | - | - | no: same | 0 | - | - |
| forge symbolic / echidna-verify / Certora / mutation | ran (mutation partial) | - | no | no | ran (mutation partial) | - | no | no |

## New stages (arm b only)

| stage | ran? | seconds | leads | M-01 | M-02 | notes |
|---|---|---|---|---|---|---|
| fork_diff | yes | 0.2 | 5 | no | **yes** | The top 2 leads are partial-port: flash L713/L718. 2 leads are FP-ish (generic "changed math" on swap/mint). |
| shadow_ledger (Foundry) | yes | 100 | 2 | **yes (likely)** | no | period_total_le_funded: real 1.609e18 vs funded 1.0e18 (over-distribution). owed_matches: real 0 vs model 1.0e18 for an idle position (skipped-period credit), not yet confirmed as a bug. |
| time_adversary | yes | 75 | 1 (after re-parse) | no | yes | fee_split broke at the boundary, long-gap and twice-in-block phases. |
| order_swap | yes | 60 | 0 | no | no | 49,936 permutation runs |
| untested_money | yes | 111 | 0 | no | no | baseline took 109 s, so only 1 mutant was planned. Under-budgeted. |
| miss_autopsy | offline only | - | - | - | - | Cheapest flag for M-02 = fork_diff. For M-01 = a weak static timestamp lead. |

## Totals

| | arm a | arm b |
|---|---|---|
| invariant breaks | 3 (fee_split, period_rewards_le_funded, time_credit_le_elapsed) | same 3 |
| breaks proven by repro | 3 of 3 (in-engine) | 3 of 3 (offline rerun after SIGKILL) |
| M-01 found | yes (Foundry, Medusa, Echidna) | yes (Medusa, Echidna, Foundry long, plus shadow_ledger) |
| M-02 found | yes (all 3 fuzzers) | yes (all 3 fuzzers, plus fork_diff and time_adversary) |
| ranked leads (top 25 in report) | 3 proven + 22 static | 3 invariant + 8 new-stage + static |
| false positives | the 22 static slither/aderyn leads are unconfirmed and treated as FP noise | the same static noise, plus about 3 new-stage FP-ish leads (generic fork_diff lines) |
| stage seconds | s0 64, s1 76, harness 50, s2 2485, s3 810 | s0 65, s1 78, harness 58, s2 2264, s3 591, new 236 |

**Verdict:** On this harness the old fuzzers already find both bugs, so the new stages add no new bug. They add a second, independent path to each bug. fork_diff flags M-02 in 0.2 s with no harness at all, and shadow_ledger flags the M-01 over-distribution from a docs-only model. That is useful when a harness is weaker. It is not proven on a second target yet.

## Not-blind AI-harness rerun (rerun-ai-20261208-100515, 40-min budget, finished 10:47)

| tool | ran? | fuzz s | breaks | reproduces? |
|---|---|---|---|---|
| Foundry short/long | yes | full slice | claimed_le_funded, owed_le_funded, seconds_le_period | owed and seconds: yes. claimed: 1 yes, 1 no |
| Medusa short/long | yes | ~475 / ~614 | seconds_le_period, owed_le_funded | yes |
| Echidna | no in-engine (export-dir bug, since fixed). Side rerun: yes, ~6 min, 0 breaks. Earlier side run found owed and seconds | - | - | - |
| ItyFuzz | yes | 81 | none | - |
| Halmos | setUp failed (library placeholders). Fixed in side rerun: 5/7 checks pass, then timeout | - | - | - |
