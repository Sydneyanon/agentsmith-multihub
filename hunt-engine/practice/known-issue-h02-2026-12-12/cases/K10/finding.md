# Votes cast after the weekly boundary rewrite the finished week's emissions

**Severity:** Medium

## Summary

`vote` writes to `currentWeek`, which only advances when `checkpoint()` runs. Between the weekly boundary and the first checkpoint, a voter sees the final tallies and redirects the finished week's emissions to their own gauge.

## Root cause

The week is taken from storage rather than from `block.timestamp`:

```solidity
function vote(address gauge, uint256 weight) external {
    uint256 week = currentWeek; // stale until checkpoint() is called
    _removeOld(msg.sender, week);
    gaugeWeight[week][gauge] += weight * votingPower(msg.sender) / 10_000;
}
```

## Attack path

1. At the weekly boundary the attacker's gauge has 8% of the votes.
2. Before the checkpoint bot runs, the attacker, holding 6% of voting power, moves all of it to their gauge, which now has 14% of the finished week.
3. The attacker calls `checkpoint()` themselves, freezing the result.

## Impact

The finished week's 1,000,000 MRL emission shifts by 60,000 MRL (about 48,000 USD) towards the attacker's gauge at the cost of honest gauges, every week, using information other voters did not have.

## Proof of concept

A Foundry test warps past the boundary, votes, checkpoints, and compares the attacker gauge's share with and without the late vote.
