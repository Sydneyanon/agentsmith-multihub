# Settlement price taken from manipulable spot lets holders drain writers' collateral

**Severity:** High

## Summary

The settlement price is the pool's spot price at the first `settle` call. A call holder flash-borrows, pushes the spot price up, calls `settle`, and unwinds, fixing an inflated settlement price that pays all calls out of writers' collateral.

## Root cause

Spot price is read once and stored as final:

```solidity
function settle(uint256 seriesId) external {
    Series storage s = series[seriesId];
    require(block.timestamp >= s.expiry && s.settlePrice == 0, "no");
    s.settlePrice = IPool(s.pool).spotPrice(); // manipulable
}
```

## Attack path

1. A call series with strike 2.0 USDC has 500,000 options outstanding, 300,000 held by the attacker.
2. At expiry the token trades at 1.9 USDC; the calls are worthless.
3. The attacker flash-borrows, buys the token to push spot to 3.0, calls `settle`, sells back and repays (cost about 25,000 USDC in fees and slippage).

## Impact

Each call pays 1.0 USDC; the attacker receives 300,000 USDC for options that expired worthless, taken from writers' collateral. Net profit about 275,000 USDC.

## Proof of concept

`test_settleManipulation` forks the L2, simulates the flash-loan sequence in one transaction and asserts writers' collateral fell by 500,000 USDC.
