# Partially filled middle hops leave user funds in the router for anyone to sweep

**Severity:** Medium

## Summary

When a middle hop reaches its price limit, the unused intermediate tokens stay in the router and the route continues with the smaller amount. `sweep` has no access control, so searchers back-run such swaps and take the leftovers.

## Root cause

`_swapHop` returns the output of a partial fill but does not refund the unused input, which stays in the router:

```solidity
for (uint256 i; i < route.length; i++) {
    (int256 used, int256 out) = IPool(route[i].pool).swap(
        address(this), route[i].zeroForOne, int256(amountIn), route[i].priceLimit, "");
    // unused = amountIn - used stays in the router
    amountIn = uint256(-out);
}
_send(route[route.length - 1].tokenOut, recipient, amountIn); // unused inputs never refunded
```

## Attack path

1. A user swaps 200,000 USDC through a three-hop route USDC -> WETH -> TKN -> DAI with 1% slippage.
2. The WETH -> TKN pool has thin liquidity near the price; the hop reaches its limit after using 79.5% of the WETH.
3. About 41,000 USD of WETH remains in the router; the TKN -> DAI hop proceeds on the smaller amount; no hop limit is breached, so the swap succeeds.
4. A searcher back-runs the swap with `sweep(WETH)` and takes the 41,000 USD.

## Impact

The user loses about 20% of the trade value. Partial fills on thin middle hops are routine for long-tail tokens, so any multi-hop user is exposed and searchers can watch for it automatically.

## Proof of concept

`test_partialHopSwept` forks the L2 deployment, executes the route above and shows the searcher's `sweep` call receiving 20.5 WETH.
