# 18-decimal reward farms with large stake supply lose nearly all rewards to truncation

**Severity:** Medium

## Summary

For a farm whose stake token has a large supply, `reward * 1e12 / totalStaked` truncates to zero or close to it on each update even when the reward token has 18 decimals. Updates happen on every stake, withdraw and claim, so on an active farm stakers receive almost nothing.

## Root cause

A 1e12 scale is too small when `totalStaked` is very large:

```solidity
function _update() internal {
    uint256 reward = (block.timestamp - lastTime) * rewardPerSecond;
    if (totalStaked > 0) accRewardPerShare += reward * PRECISION / totalStaked; // 1e12
    lastTime = block.timestamp;
}
```

## Attack path

1. A farm uses a stake token with 18 decimals and 10 billion supply; 2,000,000,000 tokens (2e27 wei) are staked.
2. The reward token has 18 decimals; `rewardPerSecond` is 0.05e18 (4,320 a day).
3. With actions every 10 seconds, `reward = 5e17` and the increment is `5e17 * 1e12 / 2e27 = 0.00025`, which truncates to 0.

## Impact

Stakers receive nothing while the farm emits 4,320 tokens a day; over a 90-day farm 388,800 reward tokens are lost. Large-supply stake tokens are common among the projects Pinion targets.

## Proof of concept

`test_truncation18` creates the farm above, simulates an action every 10 seconds for a day and asserts `pendingReward` is 0 for all stakers.
