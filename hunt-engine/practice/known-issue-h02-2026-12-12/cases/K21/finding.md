# A few gas-heavy receivers make processQueue run out of gas and freeze all withdrawals

**Severity:** High

## Summary

`processQueue` forwards all remaining gas to each recipient and pays everyone in one loop. An attacker queues 30 small withdrawals to contracts whose `receive` burns gas; the loop exceeds the block gas limit, every call reverts, and since requests cannot be skipped no one is ever paid.

## Root cause

Unbounded single-pass loop with an all-gas external call per request:

```solidity
function processQueue() external {
    for (uint256 i = head; i < tail; i++) {
        Request memory r = requests[i];
        (bool ok, ) = r.recipient.call{value: r.amount}(""); // forwards all gas
        require(ok, "pay failed");
        delete requests[i];
    }
    head = tail;
}
```

## Attack path

1. The attacker deploys a receiver whose `receive()` loops until it has used 1,000,000 gas and then returns.
2. They queue 30 withdrawals of 0.01 lsETH each to that receiver, interleaved with honest requests (40 pending in total).
3. Every `processQueue` call needs over 30,000,000 gas and reverts at the block gas limit.

## Impact

All pending and future withdrawals are frozen; at the time of the test 12,400 ETH of honest requests sit behind the attacker's entries, and the queue cannot be cleared without an upgrade. The attack costs the attacker 0.3 lsETH.

## Proof of concept

`test_gasBurnFreezesQueue` queues the 40 requests and shows `processQueue` reverting with out-of-gas at a 30M gas limit.
