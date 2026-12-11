# Liquidations run on stale hub prices and seize healthy positions

**Severity:** High

## Summary

`liquidate` uses the stored hub price without checking how old it is. After a sharp move that reverses, the hub can still hold the earlier round; a liquidator can then liquidate positions that are healthy at the real price and collect the bonus at the stale price.

## Root cause

`LumenHub.latestPrice` returns `(price, updatedAt)`, and `MarginMarket.liquidate` discards `updatedAt`:

```solidity
function liquidate(address account, uint256 repayAmount) external {
    (uint256 price, ) = hub.latestPrice(collateralAsset); // age ignored
    require(HealthMath.healthFactor(positions[account], price) < 1e18, "healthy");
    uint256 seized = repayAmount * (1e18 + bonus) / price;
    _repay(account, repayAmount);
    _transferCollateral(account, msg.sender, seized);
}
```

## Attack path

1. ETH falls from 2,000 to 1,850 USDC; reporters sign a 1,850 round and it is relayed.
2. ETH recovers to 2,000 within two minutes; reporters sign a new round, but relaying lags for several minutes on the congested L2.
3. A borrower with 100 ETH collateral and 150,000 USDC debt (threshold 80%) is healthy at 2,000 (HF 1.07) but below 1 at the stored 1,850 (HF 0.99).
4. The liquidator repays 75,000 USDC (50% close factor) and receives 75,000 x 1.08 / 1,850 = 43.78 ETH.

## Impact

The 43.78 ETH is worth 87,567 USDC at the real price, so the borrower loses 12,567 USDC on a position that was never unhealthy. Every position in the band between the stale and the real price can be liquidated the same way; on a 40M USDC book a 7.5% reversal exposes several million USDC of healthy debt.

## Proof of concept

`test_staleRoundLiquidation` in `test/MarginMarket.t.sol` relays the 1,850 round, warps five minutes without relaying the 2,000 round and liquidates the position above. It asserts the borrower's loss of 12,567 USDC measured at 2,000.
