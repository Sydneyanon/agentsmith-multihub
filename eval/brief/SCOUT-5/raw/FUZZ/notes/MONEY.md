# MONEY: functions that move value or change accounting, riskiest first

There is no lending, liquidation or external price oracle. Money sits in pool balances (LP principal and fees, protocol
fees) and in gauge balances (emissions and incentive tokens). The novel code is the gauge reward maths.

## Tier 1: reward maths (novel, holds all gauge emissions)
1. `GaugeV3.cachePeriodEarned` (GaugeV3.sol:278): public, permissionless, `caching=true` writes per-position seconds
   for any past period. It is the single gate on how much each claim pays.
2. `Position.positionPeriodSecondsInRange` (Position.sol:215): checkpoint liquidity × period seconds-per-liquidity
   inside, minus debt, with a cap at 1 week. It decides every reward.
3. `Position.update` / `initializeSecondsStart` (Position.sol:58, 428): `secondsDebtX96` rounding (up on add, down on
   remove). The checkpoint is overwritten within a period. Re-initialisation happens when `liquidity == 0`. Negative
   start values are clamped to 0.
4. `Oracle.periodCumulativesInside` (Oracle.sol:470): a period-relative "outside" convention that treats 0 as
   "uninitialised". The fallback to `endSecondsPerLiquidityPeriodX128` depends on `startTick`.
5. `Tick.cross` period branch (Tick.sol:176-188) and `Tick.clear` (deletes only the current period's entry). Ticks
   re-initialised within the same period do not set the period outside value.
6. `Oracle.newPeriod` / `RamsesV3Pool._advancePeriod` / inline period advance in `swap` (RamsesV3Pool.sol:432-455,
   749-778): records `endSecondsPerLiquidityPeriodX128` and `startTick`. It is public with no lock. On `initialize`
   it runs before slot0 is written (startTick = 0 for the first period).
7. `GaugeV3._getAllRewards` / `getReward*` / `getPeriodReward*` (GaugeV3.sol:337-560): `lastClaimByToken` set to
   `currentPeriod - 1` or to an arbitrary `period`. Claims are paid in token units from the shared balance.
8. `GaugeV3.notifyRewardAmount*` (GaugeV3.sol:147-197): funds periods, measuring the balance delta. `pushFees` first.

## Tier 2: pool core (all LP principal; mostly forked UniV3)
9. `RamsesV3Pool.swap` (RamsesV3Pool.sol:420): the price/fee loop is unchanged except **protocol fee = feeAmount *
   fp / 100** and the period bookkeeping. Payment is checked by balance after callback.
10. `RamsesV3Pool.flash` (RamsesV3Pool.sol:684): **protocol share = paid / feeProtocol (wrong unit; measured 1.25%
    instead of 80%)**. Fees are pushed into feeGrowthGlobal.
11. `RamsesV3Pool.mint` / `burn` / `_modifyPosition` → `Position._updatePosition` (external library, delegatecall):
    an `index` was added to the position key, and mint takes any recipient and any index.
12. `RamsesV3Pool.collect` (RamsesV3Pool.sol:301): pays `tokensOwed`, keyed on msg.sender.
13. `ProtocolActions.collectProtocol` (ProtocolActions.sol:48): feeCollector only, keeps 1 wei.
14. `ProtocolActions.setFee` / `RamsesV3Factory.setFee` (dynamic fee up to 10%), and `setFeeProtocol` / `setPoolFeeProtocol*`.

## Tier 3: periphery and fee routing
15. `NonfungiblePositionManager.decreaseLiquidity` / `collect` / `burn` (NFP.sol:264-401): per-NFT pool position
    (index = tokenId). The fee snapshot maths is copied from upstream.
16. `NonfungiblePositionManager.mint` / `increaseLiquidity` (NFP.sol:130-261): increaseLiquidity has no auth (upstream
    behaviour). Payer = msg.sender.
17. `NonfungiblePositionManager.getReward` (NFP.sol:421) → `GaugeV3.getRewardForOwner`.
18. `FeeCollector.collectProtocolFees` (FeeCollector.sol:72): permissionless. It splits treasury and fee distributor,
    sends everything to the treasury if there is no live gauge, and uses `approve` (not forceApprove).
19. `PeripheryPayments.sweepToken` / `unwrapWETH9` / `refundETH`: anyone can take tokens left in the NFP (upstream
    behaviour; the NFP collect to `address(0)` sends to the NFP itself).

## Tier 4: deployment and admin
20. `RamsesV3Factory.createPool` / `RamsesV3Pool.initialize` (open; first caller sets the price; pool starts with
    feeProtocol 0 until it is synced).
21. `ClGaugeFactory.createGauge` (voter only); `GaugeV3.addRewards` / `removeRewards` (voter only).
22. `RamsesV3Factory.initialize` / `enableTickSpacing` / `setFeeCollector` (restricted).
