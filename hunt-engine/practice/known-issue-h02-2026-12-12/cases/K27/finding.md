# Unconverged Newton solution in a four-asset pool lets traders withdraw more than the invariant allows

**Severity:** High

## Summary

In the four-asset pool, a moderately imbalanced state makes `getY` exhaust its 32 iterations far from the solution. The returned `y` is too low, so the swap output is too high. A trader imbalances the pool into that region and takes the excess repeatedly.

## Root cause

The loop returns the last estimate without reverting when convergence is not reached:

```solidity
function getY(uint256 i, uint256 j, uint256 x, uint256[] memory bal, uint256 A) internal pure returns (uint256 y) {
    // ... setup
    for (uint256 k; k < 32; k++) {
        uint256 yPrev = y;
        y = (y * y + c) / (2 * y + b - D);
        if (_within1(y, yPrev)) return y;
    }
    return y; // not converged, no revert
}
```

## Attack path

1. The four-asset pool holds 40,000,000 USD at `A = 2,000`.
2. The attacker swaps 14,000,000 USDC in, pushing the pool to a state where `getY` for DAI does not converge in 32 iterations.
3. They swap 1,000,000 USDT to DAI; the unconverged `y` pays out 1,018,000 DAI, 1.8% more than the invariant allows.
4. They repeat the small swap ten times and then rebalance.

## Impact

Each small swap takes about 18,000 USD from LPs; the sequence nets about 160,000 USD after fees per cycle and can be repeated. The four-asset pool is one of the two launch pools.

## Proof of concept

`test_nonConvergentFourAsset` sets up the pool, performs the imbalancing swap, asserts that `getY` exits after 32 iterations with a residual above 1e12, and measures the excess output.
