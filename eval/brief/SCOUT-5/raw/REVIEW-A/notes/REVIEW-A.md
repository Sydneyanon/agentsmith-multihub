# REVIEW-A (money maths): what was checked

Runs (logs under project/.scout5/): run-1 wasted (path prefix; pass only the file name to run-forge.sh).

## H-A1 PROVEN: idle week credits the skipped time to the previous period (gauge over-pays, insolvency)
- Code: Oracle.newPeriod (Oracle.sol:338-360) extrapolates to `period*WEEK - 1` where `period` is the NEW period;
  RamsesV3Pool._advancePeriod (749-778) / swap inline (432-455) store that as `endSecondsPerLiquidityPeriodX128` of the
  OLD lastPeriod. If no swap/mint/burn/notify/_advancePeriod happens during a whole week, the skipped week is counted
  inside the old period. Skipped periods themselves get no `periods[]` entry and compute to 0 (rewards funded for them
  via notifyRewardAmountNextPeriod/ForPeriod are stranded).
- Test: test/scout4/IdlePeriod.t.sol (run-2). Two equal LPs, 1000e18 for P0, P0+1 idle, P0+2 funded 1000e18.
  Control (pool touched in P0+1): 428.57e18 each, total 857e18. Idle: 561599 s each (sum 1,123,198 s > 604,800),
  928.57e18 each, total 1857e18 for a 1000e18 period; gauge left with 142.9e18 while P0+2 owes 1000e18 -> later
  claimers cannot be paid. Single LP: 13 days > 1-week sanity cap -> P0 reward 0 (loss case).
- Precondition: a full calendar week with no pool interaction and no notify (gauge got no votes that week, quiet pool).

## H-A2 PROVEN: exited position's period reward bricked by Tick.clear + checked int160 overflow
- Found by forge invariant (PeriodSecondsInvariant.t.sol, run-3: positionPeriodSecondsInRange panicked 0x11).
- Mechanism: Tick.clear (Tick.sol:138-141) deletes `periodSecondsPerLiquidityOutsideX128[period]` when the last LP of a
  tick exits. The exited position keeps `secondsPerLiquidityPeriodStartX128` recorded under the old outside values.
  When it was minted on fresh ticks with lower <= startTick < upper while price was outside the range, start ~ -E (or
  +E), E = previous period end SPL (~2^158.7). If price ends the period on the other side, periodCumulativesInside
  returns ~+E (or -E) and `int160(inside) - start` (Position.sol:253-255, checked) overflows -> revert. GaugeV3
  cachePeriodEarned's staticcall fails -> returns 0: the LP's earned reward for that period is never paid.
- Test: test/scout4/ClearedTickOverflow.t.sol (run-5). Alice in range 2 days then exits: price ends in range ->
  210.95e18; ticks kept alive by a dust position, same end price -> 210.95e18; ticks cleared, price ends below ->
  view reverts, reward 0. Anyone can push the end-of-week price (swap, swap back next week) to grief exited LPs.

## Checked, no finding
- P8 upper bound: sum of positionPeriodSecondsInRange over all positions per finished period <= WEEK<<96
  (PeriodSecondsInvariant.t.sol, run-6, 200x60, warp always advances, H-A2 reverts skipped): holds.
- P9 differential: exact shadow of liquidity-weighted in-range seconds vs pool value per position per period, 0.1%
  + 2 s tolerance (ShadowSecondsInvariant.t.sol, run-7, 150x80): holds. Debt rounding, re-mint after full burn in the
  same period, partial burns, cross-period checkpoints and the period-outside "0 = fallback" convention all match.
- Manual: secondsDebt rounding (up on add, down on remove) favours the protocol; cachePeriodEarned caching while
  lastPeriod == p gives the correct (capped-to-period-end) value; getPeriodReward + later getReward cannot double pay
  (periodClaimedAmount). getPeriodReward moves lastClaimByToken backwards/forwards (gas/UX only).
- Flash protocol share (team P6) re-run: ScoutBase.t.sol test_flashProtocolFeeMeasured (run-8): 6.25e12 of 5e14 (1.25%)
  instead of 80%.
