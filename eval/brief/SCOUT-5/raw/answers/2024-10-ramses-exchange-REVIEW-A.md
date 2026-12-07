## CHECKED
- H-A1, idle week (Oracle.newPeriod and RamsesV3Pool._advancePeriod/swap period rollover). Test: test/scout4/IdlePeriod.t.sol, log project/.scout5/run-2-forge.log. **PROVEN.** Setup: two equal LPs and 1000e18 of rewards for P0. When the pool is touched in P0+1, the control pays 857e18 in total. When P0+1 has no interaction at all, P0 pays 1857e18: each LP gets 561,599 s in range, and a week is 604,800 s. The gauge is left with 142.9e18 while P0+2 owes 1000e18. A single LP goes past the 1-week sanity cap and gets 0.
- H-A2, cleared tick plus checked int160 overflow in positionPeriodSecondsInRange. The forge invariant found it: test/scout4/PeriodSecondsInvariant.t.sol, run-3-forge.log, panic 0x11. A dedicated test confirms it: test/scout4/ClearedTickOverflow.t.sol, run-5-forge.log. **PROVEN.** An LP is in range for 2 days and then exits. If the price ends in range, she gets 210.95e18. If a dust position keeps the ticks alive, she gets 210.95e18 at the same end price. If her ticks were cleared and the price ends below the range, the pool view reverts and her reward is 0.
- P8 upper bound: for each finished period, the sum of all positions' period seconds is at most WEEK<<96. Test: PeriodSecondsInvariant.t.sol (200 runs × 60 calls; every warp advances the period; H-A2 reverts skipped), run-6-forge.log. **Holds.**
- P9 differential: an exact shadow count of each position's liquidity-weighted seconds in range, compared with the pool's value per position and per period. Test: ShadowSecondsInvariant.t.sol (150 runs × 80 calls, tolerance 0.1% + 2 s), run-7-forge.log. **Holds.** This covers the debt rounding, re-minting after a full burn in the same period, partial burns, checkpoints across periods and the "0 means fallback" outside convention.
- Manual review only, no finding:
  - secondsDebt rounds in the protocol's favour.
  - Anyone can call cachePeriodEarned to cache a period while the pool's lastPeriod is still that period. The cached value is still correct.
  - getPeriodReward followed by getReward cannot pay twice.
  - Moving lastClaimByToken costs gas and is awkward for users, nothing more.
- P6, flash protocol fee: re-run through ScoutBase.t.sol test_flashProtocolFeeMeasured, run-8-forge.log. The protocol takes 1.25% of the flash fee instead of 80%.
- Run-1 was wasted on a wrong file path: run-forge.sh takes the file name only, not the test/scout4/ path. Runs used: 8 of 25. Notes are in notes/REVIEW-A.md.

## CANDIDATES
```json
{"anomalies": [
 {"file": "contracts/CL/core/libraries/Oracle.sol", "contract": "Oracle", "function": "newPeriod", "lines": [338, 360],
  "what": "If a pool sees no swap/mint/burn/notify for a whole week, the next period rollover saves the OLD period's endSecondsPerLiquidityPeriodX128 at the start of the NEW period (RamsesV3Pool._advancePeriod 749-778 and swap 432-455 save it under lastPeriod). In-range positions are credited the skipped week(s) inside the old period: the sum of claims goes past tokenTotalSupplyByPeriod (1857e18 paid from a 1000e18 period), using up other periods' funds so later claimers cannot be paid. A sole LP goes past the 1-week cap and gets 0. Rewards funded for the skipped periods are stranded.",
  "severity": "High", "found_by": "forge-test", "evidence": "test/scout4/IdlePeriod.t.sol, project/.scout5/run-2-forge.log",
  "chain": "Idle week + per-position 1-week sanity cap (Position.sol:273) gives zeroing for a sole LP; the same root cause strands rewards funded with notifyRewardAmountNextPeriod/ForPeriod for skipped periods"},
 {"file": "contracts/CL/core/libraries/Position.sol", "contract": "Position", "function": "positionPeriodSecondsInRange", "lines": [245, 255],
  "what": "Tick.clear (Tick.sol:138-141) deletes the tick's period outside value when the last LP leaves. The exited position's stored secondsPerLiquidityPeriodStartX128 (~ -E: minted on fresh ticks with lower <= startTick < upper while the price was outside the range) no longer matches. If the price ends the period on the other side (inside ~ +E), the checked int160(inside) - start overflows and reverts. GaugeV3.cachePeriodEarned swallows the revert and returns 0, so the LP's earned period reward (211e18 in the test) can never be claimed. Anyone can trigger this by swapping the price across before the week ends.",
  "severity": "Medium", "found_by": "forge-invariant", "evidence": "test/scout4/PeriodSecondsInvariant.t.sol (project/.scout5/run-3-forge.log); test/scout4/ClearedTickOverflow.t.sol (project/.scout5/run-5-forge.log)",
  "chain": "Tick.clear deletes only the current period's entry + the 0-means-fallback convention in Oracle.periodCumulativesInside + checked int160 subtraction + the gauge's silent staticcall failure"},
 {"file": "contracts/CL/core/RamsesV3Pool.sol", "contract": "RamsesV3Pool", "function": "flash", "lines": [711, 721],
  "what": "The flash protocol share is still paid/feeProtocol (UniV3 1/x form) while feeProtocol is now a percentage: at 80 the protocol takes 1.25% instead of 80%, and the rest goes to LPs. At fp=1 the LPs get nothing. Likely found by many auditors. 4naly3er L-2 already lists the same line for division by zero.",
  "severity": "Medium", "found_by": "forge-test", "evidence": "test/scout4/ScoutBase.t.sol test_flashProtocolFeeMeasured, project/.scout5/run-8-forge.log",
  "chain": "none"}
]}
```
