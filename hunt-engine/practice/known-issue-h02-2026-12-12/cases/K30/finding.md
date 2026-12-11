# Permissionless rebalance with zero minimum output is sandwiched for large basket losses

**Severity:** High

## Summary

`rebalance()` can be called by anyone and swaps with no minimum output. An attacker calls it themselves inside a bundle that front-runs and back-runs each swap, taking a large share of the traded value from index holders.

## Root cause

The aggregator call passes zero as the minimum output:

```solidity
function _trade(address from, address to, uint256 amount) internal {
    aggregator.swap(from, to, amount, 0, address(this)); // minAmountOut = 0
}
```

## Attack path

1. The weekly rebalance must sell 3,000,000 USD of token A for token B.
2. The attacker builds a bundle: buy B, call `rebalance()`, sell B.
3. The basket receives 2,760,000 USD of B instead of about 3,000,000.

## Impact

Holders lose about 240,000 USD (8%) in this rebalance, and every weekly rebalance can be sandwiched the same way.

## Proof of concept

`test_sandwichRebalance` forks mainnet, executes the bundle and compares the basket value with the oracle reference.
