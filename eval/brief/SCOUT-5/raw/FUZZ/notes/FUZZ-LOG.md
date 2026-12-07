# FUZZ-LOG (fuzzing member)

Harness files (all in `project/test/scout4/`): `Handler.sol`, `Invariants.t.sol`, `PeriodSkip.t.sol`,
`BurnedPosition.t.sol`, `Replay.t.sol`, `MedusaHarness.sol`, `HalmosChecks.t.sol`. Logs: `project/.scout5/run-N-*.log`.

Handler actors: alice, bob, attacker (LPs, direct pool positions with index 0/1 and NFP positions), carol (trader),
distributor (gauge funding). Actions: direct mint / burn (partial or full) + collect / poke, NFP mint / increase /
decrease + collect, swaps bounded to ticks [-3000, 3000], flash with fee, warp, notify (current and next period),
gauge claims (direct and NFT), permissionless outside `cachePeriodEarned(caching=true)`. Six overlapping ranges.
Three campaigns: `NoIdle` (each warp ends with the permissionless `pool._advancePeriod()`), `Idle` (warps up to 16 days,
whole weeks can pass with no pool call), `Sentinel` (NoIdle + a never-burned full-range LP, so in-range liquidity is
always > 0 and all positions' seconds for a closed period must sum to exactly the period length).

| Run | Tool | File / props | Result | Conclusion |
|---|---|---|---|---|
| 1 | forge | PeriodSkip.t.sol (H-SKIP directed) | 3 pass | **H-SKIP confirmed.** Idle week p+1: endSPL(p) is extrapolated to start of p+2. Two LPs each credited 561,599 s (6.5 days) for period p; claims 928.57 + 928.57 = 1857 of a 1000 funding, draining 857 of a separate 1000 pre-funded for p+3. Control (activity in p+1): 428.57 each (6/7 split, correct). Single LP alone: credited 13 days, sanity cap zeroes it, gets 0. |
| 2 | forge invariant | Invariants.t.sol depth 150 x 48 | NoIdle 7/7 pass; Idle: P8 seconds and P8 claims fail (shrunk 6 and 11 calls, both include a >7-day warp) | Idle failures = H-SKIP, rediscovered blindly. Bug found in harness: `vm.prank` consumed by `pool.tickSpacing()` -> every NFP mint reverted (fixed in run 8). |
| 3 | forge invariant | + Sentinel (depth 200 x 64), `invariant_periodSecondsExact` | Sentinel FAIL: period 2800 sum 460k s vs 518k expected (shrunk 14 calls, no idle week) | New break -> replay. |
| 4, 6 | forge | Replay.t.sol | burned position pos3 ([-600,600], minted while tick was -3000, burned at tick 69, ticks cleared, price then moved to 3000): `positionPeriodSecondsInRange` panics 0x11 (int160 overflow at Position.sol:253-255) once the period's lastTick >= tickUpper | **H-BURN**: periodCumulativesInside returns 2^160 - E (E = periods[prev].endSPL ~ 0.79*2^159, huge because the oracle starts at time 0 with liquidity 1); minus start (= E, recorded while price was below range) overflows int160 -> revert -> gauge `cachePeriodEarned` returns 0. |
| 5, 7 | forge | BurnedPosition.t.sol | directed repro: alice (equal liquidity to bob) in range 2 days, full burn, price later above her range -> reward 0 (control with price ending in range: 145.8). Revert already happens during the week as soon as the price is above the range. | Confirmed with ordinary user actions only. |
| 8 | forge invariant | all three campaigns, NFP fix, Sentinel skips periods with a reverting position | NoIdle 7/7, Sentinel 8/8 pass (12,800 calls each, NFP mints now succeed), Idle fails as before (H-SKIP) | Apart from H-SKIP / H-BURN, no break of P1 solvency, P3 NFP mirror, P5 fee config, P8 claims <= funding, P9 exact seconds sum, P10 outside caching. |
| 12 | medusa 300 s, seqLen 100 | MedusaHarness (factory-created pool, no etch) | `property_secondsBounded` FAILS (4-call sequence: mints, then a swap ~1.12 weeks later: time 1693678524 -> 1694649965 skips period 2801); other properties hold | H-SKIP rediscovered by medusa with its own time delays. |
| 15 | forge | BurnedPosition.t.sol (4 tests) | all pass: direct LP exit -> 0 reward when claimed after the price leaves the range upward (honest ~142.9); claiming right after exit while still in range pays 142.86; NFP path: `earned()` 178.56 right after full `decreaseLiquidity`, 0 once the price moves above the range, claim after the week = 0 | H-BURN reachable through the NFP with ordinary actions. Rewards are not redistributed: they stay stuck in the gauge. |
| 14 | halmos (loop 5) | HalmosChecks: `check_debtNoInflation` (mint L at a, burn L at b: credit <= L(b-a)/2^32), `check_debtTwoDeposits`, `check_getCheckpoint` (binary search returns last checkpoint <= period) | debtNoInflation TIMEOUT (175 paths, 363 s); debtTwoDeposits TIMEOUT (582 paths, 363 s); getCheckpoint PASS (64 paths, symbolic proof for 1-4 checkpoints) | solver limit on mulDiv; backed by concrete fuzz (run 17). |
| 16 | forge fuzz | DebtFuzz.t.sol | debtNoInflation panic with L > int128 max | harness artefact (pool caps liquidity via toInt128); bound fixed. |
| 17 | forge fuzz 20k runs each | DebtFuzz.t.sol | 3/3 pass | `secondsDebtX96` rounding never credits more than liquidity x time; `getCheckpoint` correct for 1-4 checkpoints. |
| 13 | echidna | MedusaHarness | could not run: echidna 2.4 refuses unlinked external libraries (Position/Oracle/ProtocolActions) | tool limitation, not a result. |

(Run numbers 9-11 were not mine; the counter is shared.)

## Conclusions

**H-SKIP (Medium).** `RamsesV3Pool._advancePeriod` (749-778) and the inline rollover in `swap` (432-455) call
`Oracle.newPeriod` (Oracle.sol:338-360) with the *current* period, so when the pool had no call during a whole week,
`periods[lastPeriod].endSecondsPerLiquidityPeriodX128` includes the idle weeks. `periodCumulativesInside` for the old
period (Oracle.sol:538-540) then credits every in-range position with the idle weeks too. Effects, measured: with
several LPs, period-p claims exceed period-p funding (1857 of 1000) and drain other periods' rewards; a lone LP is
credited > 1 week and the sanity cap (Position.sol:273) zeroes it. The skipped period's `periods[p+1]` is never written,
so any reward pre-funded for it (`notifyRewardAmountNextPeriod/ForPeriod`) earns 0 seconds for everyone (inferred from
code; periods[p+1] all zero, not separately asserted). Condition: a full calendar week with no swap/mint/burn/notify on
the pool (low-activity pools, or a gauge not voted that week). Found by forge-invariant (Idle) and medusa independently.

**H-BURN (Medium).** After a full exit, `Tick.clear` (Tick.sol:138-141) resets the period "outside" values of the
position's ticks to the startTick-based defaults, while the position's `secondsPerLiquidityPeriodStartX128` was taken
with different values. `positionPeriodSecondsInRange` then computes `int160(inside) - start` (Position.sol:253-255) in
checked arithmetic; with E ~ 0.79*2^159 (period-start SPL, huge because `Oracle.initialize(obs, 0)` starts the clock at
time 0 with liquidity 1) the subtraction overflows and reverts. `GaugeV3.cachePeriodEarned` (297-307) turns the revert into
0, so the LP's earned rewards for that week are unclaimable and stay stuck in the gauge. Trigger seen: position first
touched in the week while the price is out of its range on one side (mint, or NFP collect which pokes), price then in
range, LP fully exits, price ends the week out of range on the other side; the position's ticks are not shared. Claiming
before the price leaves the range avoids it. Found by forge-invariant Sentinel campaign; directed repro for direct and
NFP positions.

Held under all campaigns: pool solvency (P1), NFP liquidity mirrors pool (P3, NFP functions only), unprivileged actors
cannot change fee / fee split (P5), claims per period <= funding when no week is idle (P8), exact seconds sum per period
with permanent liquidity (P9), outside `cachePeriodEarned` caching never let claims exceed funding (P10).
