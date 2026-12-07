# FORK: in-scope files compared with `upstream/Uniswap_v3-core`

Upstream holds only v3-core. NonfungiblePositionManager is compared against v3-periphery from memory (no copy here).
The gauge files come from Ramses V2 (no upstream copy): treat them as wholly new.

| In-scope file | Original | Status |
|---|---|---|
| core/RamsesV3Factory.sol | UniswapV3Factory.sol | heavily changed |
| core/RamsesV3PoolDeployer.sol | UniswapV3PoolDeployer.sol | changed |
| core/RamsesV3Pool.sol | UniswapV3Pool.sol | changed in many places (+ ProtocolActions.sol, PoolStorage.sol, new) |
| core/libraries/Oracle.sol | libraries/Oracle.sol | changed + new functions |
| core/libraries/Position.sol | libraries/Position.sol | almost entirely new |
| core/libraries/Tick.sol | libraries/Tick.sol | changed (cross, clear); getFeeGrowthInside and update are the same |
| gauge/GaugeV3.sol, ClGaugeFactory.sol, FeeCollector.sol | none (Ramses) | new |
| periphery/NonfungiblePositionManager.sol | v3-periphery NFP | changed |

## RamsesV3Factory
- Pools are keyed by **tickSpacing** (not fee). `tickSpacingInitialFee` holds 1/5/10/50/100/200 → 100…20000.
- Ownership replaced by OZ `AccessManaged` (`restricted`). `initialize(deployer)` is set once.
- `createPool(tokenA, tokenB, tickSpacing, sqrtPriceX96)`: optional initialize in the same tx. The pool is created via
  the external deployer (the parameters are read back from the factory).
- New: `feeProtocol` (a percentage, default 80), per-pool `_poolFeeProtocol` (0 means use the default, so a pool can
  never be set to 0% while the global value is nonzero), `setPoolFeeProtocol(Batch)` pushes to the pool,
  `setFeeCollector`, and `setFee(pool, fee)` (dynamic fee).
- `enableTickSpacing`: cap is `< 16384` (same as upstream); takes a fee `< 1e6`.

## RamsesV3PoolDeployer
- `deploy` only by the factory. Salt = keccak(token0, token1, tickSpacing). `parameters()` proxies to the factory.
  `poolBytecode()` added.

## RamsesV3Pool
- Storage moved to ERC-7201 `PoolStorage` (fee lives in storage and is changeable). `Position`, `Oracle`
  (newPeriod / periodCumulativesInside / snapshotCumulativesInside) and `ProtocolActions` are external libraries
  (delegatecall).
- `NoDelegateCall` removed.
- `initialize`: `Oracle.initialize(obs, 0)` (time 0, upstream uses block.timestamp). `_advancePeriod()` runs before slot0
  is written (startTick 0). `feeProtocol: 0`.
- `mint/burn/collect/_modifyPosition`: new `index` argument in the position key. `mint`/`burn` have the
  `advancePeriod` modifier. `_modifyPosition` delegates to `Position._updatePosition` (which re-reads slot0.tick).
- `swap`: inline period rollover before the lock check (newPeriod, periods[...]). The protocol fee is now
  `feeAmount * feeProtocol / 100` (upstream `feeAmount / feeProtocol`). `Tick.cross` gets
  `endSecondsPerLiquidityPeriodX128` and `periodStartTick`. Single `feeProtocol` (upstream packs two 4-bit values).
- `flash`: protocol share is **still `paid / feeProtocol`** (upstream 1/x semantics) → inconsistent with the
  percentage (P6, measured).
- `collectProtocol`: only `factory.feeCollector()`. Logic in ProtocolActions (keeps 1 wei).
- New: `setFee` (factory only, ≤ 100000 = 10%), public `setFeeProtocol()` (syncs from the factory), public
  `_advancePeriod()`, `positionPeriodSecondsInRange`, `periods`, `lastPeriod`, `readStorage`.
- `snapshotCumulativesInside` moved into Oracle (the logic is like upstream, but `require(initialized)` stays).

## Oracle
- `transform/initialize/write/grow/lte/binarySearch/getSurroundingObservations/observeSingle/observe`: the same as
  upstream (custom errors).
- New `newPeriod`: rewrites `self[index]` with timestamp `period*WEEK-1` and accumulators extrapolated with the current
  tick and liquidity. Returns the period-end seconds-per-liquidity.
- New `periodCumulativesInside`: a per-period version using `periodSecondsPerLiquidityOutsideX128[period]`, with
  value 0 meaning "use `periods[prev].endSecondsPerLiquidityPeriodX128` if tick <= startTick". The period end is
  capped by `lastPeriod*WEEK + WEEK - 1`.

## Position (new)
- Key = keccak(owner, index, lo, hi). `update`: fee maths as upstream, plus checkpoints `(period, liquidity)` (push or
  overwrite), plus `secondsDebtX96` adjustments (round up on add, down on remove).
- `getCheckpoint` (binary search), `positionPeriodSecondsInRange` (the core of rewards), `_updatePosition` (moved
  from the pool: observeSingle, Tick.update ×2, flip, getFeeGrowthInside, period seconds, initializeSecondsStart,
  update, Tick.clear with period), `initializeSecondsStart`.
- Upstream's `require(liquidity > 0, 'NP')` for pokes is kept.

## Tick
- `tickSpacingToMaxLiquidityPerTick`, `getFeeGrowthInside`, `update`: the same as upstream.
- `clear(self, tick, period)`: also deletes `periodSecondsPerLiquidityOutsideX128[period]` (only that period).
- `cross`: also writes `periodSecondsPerLiquidityOutsideX128[period]` with the "tick <= periodStartTick && before == 0
  → subtract endSecondsPerLiquidityPeriod" rule.

## NonfungiblePositionManager vs v3-periphery
- PoolKey uses tickSpacing. `POOL_INIT_CODE_HASH` is hard-coded (see the ScoutBase harness note).
- **Each tokenId is its own pool position (`index = tokenId`, recipient = NFP).** Upstream shares a pool position.
- `Position` drops nonce/operator. ERC721Permit is removed. OZ v5 ERC721Enumerable, `_checkAuthorized`.
- `mint` uses `_mint` (not safe), and the NFT is minted after the pool mint (the callback pays first).
- `increaseLiquidity`: no auth (same as upstream).
- New `getReward(tokenId, tokens)` → `gauge.getRewardForOwner`. It looks up the gauge through `voter.gaugeForPool`.
- `burn` deletes the position. No reward claim happens on burn or transfer.

## Gauge / FeeCollector / ClGaugeFactory
- New code. Highest priority for the team (see MONEY Tier 1).
