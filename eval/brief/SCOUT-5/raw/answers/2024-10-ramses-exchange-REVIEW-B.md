## CHECKED
- H1, an idle week inflates the previous period's rewards. **Confirmed.**
  - Root cause: `Oracle.newPeriod` extrapolates the accumulator to the start of the new period. `_advancePeriod` and `swap` then store that value as `periods[lastPeriod].endSecondsPerLiquidityPeriodX128`. So when no period advance happens for a whole week, the period before that week is credited with 2 weeks of time.
  - Main test: `test/scout4/IdleWeek.t.sol`, log `project/.scout5/run-2-forge.log`. Three equal LPs, period P1 funded with 1000e18, P2 left idle. Each LP claimed 666.67e18 for P1 (fair share 333.33e18), so 2000e18 was paid out for P1. The extra 1000e18 came from P3's funding, and the gauge was left with 2 wei.
  - Control in the same file: anyone calls `pool._advancePeriod()` during P2, and each LP gets 333.33e18.
- H1 variants. **Confirmed.** Test: `test/scout4/IdleWeek2.t.sol`, log `project/.scout5/run-5-forge.log`.
  - A single LP is credited 2 weeks, which is over the 1-week sanity cap, so the cap zeroes it. The LP gets 0 for P1 and the 1000e18 stays stuck in the gauge. The control (period advanced during P2) pays 1000e18.
  - Rewards funded for the idle week itself through `notifyRewardAmountNextPeriod` pay 0 and stay stuck, because `periods[idle]` is never written.
  - The first version of this test (runs 3 and 4) measured the wrong period: a `block.timestamp` read after `vm.warp` in the same function came back stale. I fixed it with absolute period constants. Run 5 is the valid evidence.
- H2, first-period `startTick` is recorded as 0 because `initialize` runs `_advancePeriod` before slot0 is written. **Refuted.**
  - Test: `test/scout4/FirstPeriodStartTick.t.sol`, log `project/.scout5/run-6-forge.log`. Pool initialized at tick -5000, with tick crossings. Seconds in range in P0 (3.5 days and 2.5 days) and in P1 (3.5 days each) came out exact.
  - The fallback value and the `Tick.cross` rule use the same constant, so the result stays consistent.
- Reviewed by hand, no finding:
  - `Tick.cross` and `Tick.clear` period semantics.
  - `cachePeriodEarned` caching a period while the pool's `lastPeriod` still equals it. The cached value is correct unless the next week is idle (the H1 case).
  - `swap` advancing the period before its lock check, and `_advancePeriod` being public with no lock: no state difference found.
  - The FeeCollector proxy initializer.
  - The flash fee issue (P6) was already logged by MAP; I did not re-check it.
- Budget: 6 of 25 runs used. Run 1 was wasted on a wrong path argument. Notes are in `notes/REVIEW-B.md`.

## CANDIDATES
```json
{"anomalies": [
 {"file": "contracts/CL/core/libraries/Oracle.sol", "contract": "Oracle", "function": "newPeriod (stored by RamsesV3Pool._advancePeriod / swap inline advance)", "lines": [338, 360],
  "what": "If the pool's period is not advanced for one full week k (no swap/mint/burn/notifyRewardAmount; notifyRewardAmountNextPeriod/ForPeriod do not advance), the next advance records periods[k-1].endSecondsPerLiquidity at the start of week k+1. Every in-range LP is credited 2x seconds for k-1: with several LPs, claims for k-1 exceed its funding and are paid from other periods' or tokens' gauge funds (measured: 3 LPs took 2000e18 of a 1000e18 period, draining the next period's 1000e18). A sole LP or a large one exceeds the 1-week cap and gets 0, so the funds lock. Rewards funded for the idle week itself are never payable.", "severity": "Medium",
  "found_by": "forge-test", "evidence": "test/scout4/IdleWeek.t.sol (project/.scout5/run-2-forge.log); test/scout4/IdleWeek2.t.sol (project/.scout5/run-5-forge.log)",
  "chain": "Combines the newPeriod end-time extrapolation, the GaugeV3.notifyRewardAmountNextPeriod/ForPeriod paths that do not call _advancePeriod (GaugeV3.sol:165-197), and the per-position-only sanity cap (Position.sol:272-275). Could be argued High: other LPs' rewards are stolen with no attacker privilege, but it needs an idle week."}
]}
```
