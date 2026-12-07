# REVIEW-B (prices, periods, ticks, upgrades)

Runs used: 6 of 25 (run 1 wasted: wrong path argument; pass the bare file name to run-forge.sh).
Harness gotcha: after vm.warp, a block.timestamp read in the SAME test function can be stale (via-ir). Use absolute
period constants (START / WEEK + n) or read the period inside a helper. Run 3 mis-measured P0 because of this; run 4 showed it.

## H1 CONFIRMED: an idle week inflates (or wipes) the previous period's rewards
Root cause: `Oracle.newPeriod` (Oracle.sol:338-360) extrapolates the accumulator to `period*WEEK-1` where `period` is the
NEW period, and `_advancePeriod`/`swap` (RamsesV3Pool.sol:749-778, 432-455) store it as `periods[_lastPeriod].end`.
If nothing advances the pool during week k (no swap/mint/burn/notifyRewardAmount; notifyRewardAmountNextPeriod/ForPeriod
do not advance), the advance in week k+1 records period k-1's end at the start of k+1, so period k-1 is credited 2 weeks
of seconds-per-liquidity. Period k is never written (previousPeriod/startTick/end = 0) and pays nothing.
- `test/scout4/IdleWeek.t.sol` (run 2, project/.scout5/run-2-forge.log): 3 equal LPs, P1 funded 1000e18, P2 idle.
  Each claims 666.67e18 for P1 (fair 333.33e18). Total 2000e18 paid for P1; the extra 1000e18 came from P3's funding
  (gauge left with 2 wei). Control (anyone calls `pool._advancePeriod()` in P2): 333.33e18 each.
- `test/scout4/IdleWeek2.t.sol` (run 5, project/.scout5/run-5-forge.log): single LP: 2 weeks > 1-week sanity cap ->
  0 seconds, P1 reward 0, 1000e18 stuck (control 1000e18). Rewards funded for the idle week itself via
  notifyRewardAmountNextPeriod: 0 paid, stuck.
- Condition: one full week without any pool interaction or gauge notify (low-activity pool with no votes that week).
  Not in 4naly3er / README known issues.

## H2 REFUTED: first-period startTick = 0 (initialize runs _advancePeriod before slot0)
`test/scout4/FirstPeriodStartTick.t.sol` (run 6, project/.scout5/run-6-forge.log): pool initialized at tick -5000,
ranges whose ticks lie between -5000 and 0, crossings in P0. Seconds in P0 (3.5d / 2.5d) and P1 (3.5d each) are exact.
The fallback rule is self-consistent within a period (read fallback and Tick.cross rule use the same constant).

## Reviewed, no finding
- Tick.cross/clear period rule and Tick.update not setting the period value: consistent by construction (relative
  differences); positions alive since period start always have initialized ticks.
- cachePeriodEarned freezing period p while pool lastPeriod == p: periodCumulativesInside caps time at period end and
  uses slot0.tick = the lastTick the advance would record, so the frozen value equals the final one (unless the
  NEXT week is idle: then the frozen value is the correct one and uncached claims get the inflated one, see H1).
- swap advances before the lock check; _advancePeriod public with no lock: calling it inside flash callback equals
  calling it before; no state difference found.
- FeeCollector proxy: implementation constructor disables initializers; initialize is `initializer`. No issue.
- Flash protocol fee (P6) already recorded by MAP.
