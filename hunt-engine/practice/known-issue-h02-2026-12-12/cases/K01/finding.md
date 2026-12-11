# Self-executing traders choose the best price in a 60-second window at the vault's expense

**Severity:** High

## Summary

`executeOrder` accepts any signed price with a timestamp within 60 seconds and does not require it to be later than the order. A trader queues an order and executes it themselves with whichever recent signed price is best, giving a free option against the LP vault.

## Root cause

The price is only checked for freshness, not for being after the order was queued:

```solidity
function executeOrder(uint256 orderId, SignedPrice calldata p) external {
    Order memory o = orders[orderId];
    require(verifier.isValid(p), "sig");
    require(block.timestamp - p.timestamp <= 60, "stale"); // any price in the last minute
    _fill(o, p.price);
}
```

## Attack path

1. The trader collects signed ETH prices from the public feed continuously.
2. They queue a 50x long of 2,000,000 USD notional.
3. From the prices signed in the last 60 seconds they submit the lowest (0.3% below the current price) and execute their own order.
4. They close immediately at the current price.

## Impact

The trader books 0.3% of 2,000,000 = 6,000 USD per round trip, paid by the LP vault; repeated hundreds of times a day this drains the vault at several hundred thousand USD per week.

## Proof of concept

`test_cherryPick` queues and executes with a 45-second-old signed price and asserts the vault loss on immediate close.
