# PROMISES (Ramses V3 CL): written by MAP, the first team member

Paths are relative to `project/`. "README" is `KNOWN/README.md` (the contest README). Harness: `test/scout4/ScoutBase.sol`.

Known and paid-nothing: fee-on-transfer tokens; anything already in UniV3 audits or UniV3 design; every 4naly3er line.
4naly3er L-2 lists `RamsesV3Pool.sol:713/718` (`paid0 / feeProtocol`) as "division by zero". That is a different root
cause from P6 below, but the judge may still treat the line as known. L-3 lists `RamsesV3Pool.sol:159`
(`Oracle.initialize($.observations, 0)`) as "initializer front-run".

## Solvency and withdrawals

**P1. Pool solvency.** For every pool, at all times:
`token0.balanceOf(pool) >= Σ_positions tokensOwed0 + protocolFees.token0 + (token0 value of all active liquidity at the
current price, rounded up)`. The same holds for token1.
- Source: UniV3 design. Implied by `RamsesV3Pool.sol:286-295` (mint pays rounded up), `:349-356` (burn credits
  tokensOwed), and `:314-325` (collect is capped by tokensOwed).
- Changed by: `mint`, `burn`, `collect`, `swap`, `flash`, `collectProtocol`, `setFee` (fee level).
- Test: the handler tracks every position key, and the invariant sums tokensOwed plus protocolFees. Simpler form:
  after burning every position and collecting everything, the pool balance is still >= protocolFees, and every
  `collect` succeeds.

**P2. Only the owner (or an approved address) can withdraw a position's liquidity or fees.** README "Main invariants" 1:
"Users cannot withdraw liquidity from someone else's position unless explicitly given approval on-chain."
- Pool: `burn` and `collect` key the position by `msg.sender` (`RamsesV3Pool.sol:312,341`). NFP:
  `decreaseLiquidity`, `collect` and `burn` use `isAuthorizedForToken` (`NonfungiblePositionManager.sol:184-188,270,329,396`).
- Watch: `increaseLiquidity` (`NonfungiblePositionManager.sol:196`) has no auth check (same as upstream). Pool `mint`
  takes any `recipient` and any `index` (`RamsesV3Pool.sol:267`), so anyone can add liquidity into the NFP's position
  for any tokenId, including a tokenId not minted yet (`index` = the future `_nextId`).
- Test: an attacker handler calls every NFP and pool function on victims' ids and positions. Victim balance plus
  claimable never decreases except through the victim's own calls.

**P3. NFP positions behave like direct pool positions.** README invariant 4. NFP `Position.liquidity` equals the pool
position's `liquidity` for key `(nfp, tokenId, lo, hi)`. NFP `tokensOwed` plus pending fee growth equals what the pool
pays out.
- Code: `NonfungiblePositionManager.sol:130-182, 196-324`. Each tokenId is now its own pool position
  (`index = tokenId`). Upstream shares one pool position per (nfp, lo, hi).
- Breakable: a direct `pool.mint(recipient = nfp, index = id)` raises the pool-side liquidity without raising the NFP
  record. The extra liquidity is stranded, and it also counts toward the gauge's seconds-in-range for that id (P9).
- Test: `assertEq(nfp.positions(id).liquidity, pool.positions(key).liquidity)` after any sequence that uses only NFP
  functions. Also check that an outside mint breaks it.

**P4. Fee accounting.** Per swap step, `feeAmount = LP part + protocol part`. LPs get
`feeGrowthGlobal += LPpart * 2^128 / liquidity`. The protocol gets `protocolFees += feeAmount * feeProtocol / 100`.
- Source: `RamsesV3Pool.sol:539-552`; `ProtocolActions.sol:27-28` ("Set % share of the fees that do not go to liquidity
  providers / Fees start at 80%"); `RamsesV3Factory.sol:58-60` ("80% to FeeCollector").
- Changed by: `swap`, `flash`, `setFee`, `setFeeProtocol`.
- Test: for one swap, `Δ protocolFees ≈ totalFee * fp / 100` and `Σ LP fees collected ≈ totalFee * (100-fp) / 100`,
  within rounding.

**P5. Fee level and fee split change only through restricted roles.** README invariant 3: "Only restricted roles can
modify swap fee splits and dynamic fees between LPers and voters."
- Code: `RamsesV3Factory.sol:106-179` (`restricted`). `ProtocolActions.setFee` checks `msg.sender == factory`.
- Pool `setFeeProtocol()` (`RamsesV3Pool.sol:728`) is permissionless, but it only copies `factory.poolFeeProtocol(pool)`.
  The pool starts with `feeProtocol = 0` (`RamsesV3Pool.sol:169`) and stays there until someone calls it. Swaps in
  that window give 100% of fees to LPs.
- Test: an unprivileged handler calls everything. Assert that `pool.fee()` and `slot0.feeProtocol` equal the values
  the governor set.

**P6. The flash protocol share matches the swap protocol share.** This is implied by P4 and the 80% NatSpec.
- **Observed violation (forge run 3, `test_flashProtocolFeeMeasured`):** `RamsesV3Pool.sol:713,718` computes
  `pFees = paid / feeProtocol`, the UniV3 `1/x` form, while `feeProtocol` is now a percentage. With fp = 80, a
  5e14 flash fee gave the protocol 6.25e12 (1.25%) where 80% would be 4e14. The rest goes to LPs through
  feeGrowthGlobal. Impact: voters and treasury lose about 98% of the protocol share of flash fees. At fp = 1 the
  protocol takes 100% and LPs get nothing. The line is also in 4naly3er L-2 (division by zero), which is a different
  root cause. Likely Medium, and likely found by many auditors.

**P7. Protocol fee collection.** Only `factory.feeCollector()` can call `collectProtocol` (`RamsesV3Pool.sol:738`).
`FeeCollector.collectProtocolFees` is permissionless (`FeeCollector.sol:72`). It sends `treasuryFees / 10000` to the
treasury and the rest to the gauge's fee distributor. It sends everything to the treasury when there is no live gauge
or `!isTokenLive`.
- Test: the sum of what the treasury and the fee distributor received equals the pool's protocolFees drop (pool keeps
  1 wei per token). An unprivileged caller cannot redirect funds.

## Rewards (gauge)

**P8. Rewards per period are bounded by funding.** For every period p and token t:
`Σ_positions claimed(p, t) <= tokenTotalSupplyByPeriod[p][t]`. Equivalently
`Σ_positions periodSecondsInsideX96(p) <= 1 week * 2^96`.
- Source: README "Attack ideas": "reward accounting being accurate and not substantially inflated or deflated from
  reality". Formula at `GaugeV3.sol:321-325`: `amount = supply * secondsX96 / (WEEK << 96)`. The sanity cap at
  `Position.sol:272-275` zeroes values above `1 week * Q96`, but only per position.
- Changed by: pool `mint`/`burn`/`swap`/`_advancePeriod` (seconds accounting); `notifyRewardAmount*`; `getReward*`;
  `getPeriodReward*`; `cachePeriodEarned`.
- Test (top priority for fuzzing): a handler with several LPs (NFP and direct, overlapping ranges, full burn and
  re-mint in the same period, pokes), swaps that cross ticks, and warps across period boundaries. Invariant:
  `Σ pool.positionPeriodSecondsInRange(p, …) over all positions <= WEEK << 96` for every finished p, and
  `Σ claimed <= supply`.

**P9. Rewards are proportional to in-range liquidity × time.** For a single LP alone in range, the reward equals
supply × (seconds in range / week). Smoke test result: alice in range for 6/7 of the period received 857.14 of 1000 ✓.
- Novel maths: `Position.sol:58-149` (`secondsDebtX96`, checkpoints), `Position.sol:215-276`
  (`positionPeriodSecondsInRange`), `Oracle.sol:338-360` (`newPeriod`), `Oracle.sol:470-549`
  (`periodCumulativesInside`), `Tick.sol:152-190` (`cross`, period outside), `Tick.sol:138-141` (`clear` deletes only
  the current period's entry).
- Test: two LPs with known liquidity and in-range windows. Rewards are split pro rata within 0.1%.

**P10. Each (position, period, token) is paid at most once.** `periodClaimedAmount` is subtracted
(`GaugeV3.sol:327-332`).
- Risk: `cachePeriodEarned` is **public and permissionless** with `caching = true` (`GaugeV3.sol:278-319`). Anyone can
  freeze `periodNfpSecondsX96[p][hash]` for any position and any past period (`p < now/WEEK`), even if the pool has
  not advanced its period yet. Check whether the frozen value can differ from the final one, for example when the
  pool's `lastPeriod` is still p, or for positions whose checkpoint or tick state changes afterwards. Also check
  whether `getPeriodReward` on the current period (not cached) followed by later caching can claim twice or lock funds.
- Test: claim in every order (current-period claim, then period end, then full claim; outside caching first).
  Total claimed must be <= the honest amount.

**P11. Gauges never brick.** README invariant 2: "Gauges should never be bricked or revert on claiming protocol
emissions if they have emissions from being voted on."
- `notifyRewardAmount` has `pushFees` and calls `feeCollector.collectProtocolFees` → FeeCollector → feeDist. If that
  reverts, notify reverts. `getReward` loops from `lastClaim` to the current period (gas grows with idle periods).
  `removeRewards` / `isReward`.
- Test: notify after FeeCollector edge states (no gauge, dead gauge, treasuryFees = 10000, zero fees, a token that
  reverts on approve). `getReward` after many idle weeks.

**P12. Reward access control.** `getReward(tokenId)` and `getPeriodReward(tokenId)`: NFT owner, approved or operator
only. They pay `msg.sender` / `receiver`. `getRewardForOwner`: only the voter or the NFP, and it pays the NFT owner.
Direct positions: only `msg.sender == owner` (`GaugeV3.sol:337-491`).
- Note: rewards follow the NFT, not the depositor. Unclaimed past rewards move with a transfer (by design).

## Oracle and period bookkeeping

**P13. Oracle monotonicity and correctness.** `observe` returns linear interpolations of true tick and
seconds-per-liquidity accumulators.
- Changes from upstream: `Oracle.initialize($.observations, 0)` writes time **0**, not block.timestamp
  (`RamsesV3Pool.sol:159`). `newPeriod` overwrites the latest observation's timestamp with `period*WEEK-1`
  (`Oracle.sol:338-360`). `initialize()` runs `_advancePeriod()` **before** writing slot0, so the first period's
  `startTick` = 0 whatever the real price (`RamsesV3Pool.sol:161-171`).
- Test: compare TWAP from `observe` with a shadow accumulator across period rollovers and right after init.

**P14. Period state is advanced before any position or tick change in a new week.** `mint`/`burn` use
`advancePeriod`. `swap` advances inline. `flash`, `collect`, `increaseObservationCardinalityNext` and
`setFeeProtocol` do not. `_advancePeriod()` is public, has no lock, and can be called inside callbacks.

**P15. Access to factory admin.** `initialize`, `enableTickSpacing`, `setFeeProtocol`, `setPoolFeeProtocol*`,
`setFeeCollector` and `setFee` are restricted through AccessManager. `createPool` is open, and `initialize` on a new
pool is open: first-caller price, known UniV3 behaviour.
