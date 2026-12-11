# Delegators exit before slash sync and push the full loss onto those who remain

**Severity:** Medium

## Summary

`requestWithdrawal` values shares from `totalAssets`, which does not yet include a slash the oracle has already reported. A delegator who withdraws between the report and `syncOperator` exits at the pre-slash rate, and the entire slash is then charged to the delegators who stayed.

## Root cause

The pending slash is not deducted when pricing a withdrawal:

```solidity
function requestWithdrawal(uint256 operatorId, uint256 shares) external returns (uint256 ticket) {
    Pool storage p = pools[operatorId];
    uint256 amount = shares * p.totalAssets / p.totalShares; // pending slash ignored
    _burn(operatorId, msg.sender, shares);
    p.totalAssets -= amount;
    ticket = queue.enqueue(msg.sender, amount);
}
```

## Attack path

1. Operator #12, which the Watcher has not flagged, is slashed 10% of its 5,000,000 HAL pool; the oracle reports it in block N.
2. A delegator holding 40% of the pool sees the report and calls `requestWithdrawal` in block N, locking 2,000,000 HAL at the old rate.
3. `syncOperator` then deducts the full 500,000 HAL slash from the remaining 3,000,000 HAL.

## Impact

Remaining delegators lose 16.7% instead of 10%, i.e. 300,000 HAL more than their pro-rata share, which the exiting delegator avoids. Unflagged slashes are the common case, since the Watcher only flags faults it sees coming, so most slashes leave this window open to anyone watching the oracle.

## Proof of concept

`test_exitBeforeSync` reports a 10% slash for an unflagged operator, has a 40% holder request withdrawal in the same block, syncs, and asserts the remaining delegators' assets fell from 3,000,000 to 2,500,000 HAL.
