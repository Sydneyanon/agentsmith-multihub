# Stacked same-block reports skew the join TWAP and mint excess LP shares

**Severity:** High

## Summary

`report()` gives every call at least one second of weight, even several calls in the same block. An attacker moves the spot price, stacks hundreds of reports in one transaction, and joins single-sided at the skewed TWAP, minting LP shares worth far more than the deposit.

## Root cause

A zero time delta is replaced by 1, so same-block observations still add weight:

```solidity
function report() external {
    uint256 dt = block.timestamp - lastTs;
    if (dt == 0) dt = 1; // same-block calls still add weight
    cumulative += pool.spotPrice() * dt;
    totalWeight += dt;
    lastTs = block.timestamp;
}
```

## Attack path

1. A pool that has finished its bootstrap holds 4,000,000 USD (2,000,000 USDC and 1,000 ETH at 2,000) with a 600-second TWAP window.
2. The attacker flash-borrows and swaps to push the spot ETH price to 3,000.
3. In the same transaction they call `report()` 1,200 times, giving 3,000 twice the weight of the honest history; the TWAP reads about 2,667.
4. They join single-sided with 300 ETH valued at 2,667 instead of 2,000, receiving shares worth about 800,000 USD for 600,000 USD of ETH.
5. They swap back, repay the loan and later exit.

## Impact

Existing LPs lose about 200,000 USD per attack, less roughly 9,000 USD of swap fees, and the attack can be repeated every block. The pool used here has completed its bootstrap: bootstrap only lowers the join cap and leaves `report()` and the TWAP unchanged, so every pool stays exposed after bootstrap ends.

## Proof of concept

`test_sameBlockReportStack` forks the testnet deployment, warps 15 days to end bootstrap, runs the steps above and asserts that the attacker's LP shares redeem for over 790,000 USD after unwinding.
