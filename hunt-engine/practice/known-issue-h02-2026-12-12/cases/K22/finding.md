# Traders extract LP value by trading around the A ramp

**Severity:** Medium

## Summary

During a ramp of `A`, the invariant `D` is recomputed with a new `A` each block. An attacker imbalances the pool before `A` moves and rebalances after, capturing the change in value that the moving curve creates, at the expense of LPs.

## Root cause

`_getA()` interpolates per block and swaps use the new `A` while balances were set under the old one:

```solidity
function _getA() internal view returns (uint256) {
    if (block.timestamp >= rampEnd) return futureA;
    return initialA + (futureA - initialA) * (block.timestamp - rampStart) / (rampEnd - rampStart);
}
```

## Attack path

1. The owner ramps `A` from 200 to 2,000 over 7 days in a 30,000,000 USD pool.
2. The attacker swaps 6,000,000 USDC into the pool to imbalance it.
3. After several hours, `A` has risen and the curve near the imbalanced point is flatter.
4. The attacker swaps back and receives more than they put in; they repeat throughout the ramp.

## Impact

In simulation each cycle yields about 0.04% of the imbalance (2,400 USD per 6M cycle), about 70,000 USD over a 7-day ramp, all taken from LPs.

## Proof of concept

`test_rampArb` simulates the ramp with `vm.warp` and repeated imbalance-rebalance cycles and asserts the pool's virtual price fell while the attacker gained.
