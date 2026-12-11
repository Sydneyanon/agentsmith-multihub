# Supplying with a flash loan around distribute() steals the weekly incentives

**Severity:** High

## Summary

Rewards are allocated by balances at the instant of `distribute()`. An attacker flash-borrows from another venue, supplies, calls `distribute()`, withdraws and repays in one transaction, receiving most of the week's rewards.

## Root cause

Allocation uses a single point-in-time balance rather than time-weighted balances:

```solidity
function distribute() external {
    require(block.timestamp >= epochEnd, "early");
    uint256 total = pool.totalSupplied();
    for (uint256 i; i < suppliers.length; i++) {
        address s = suppliers[i];
        accrued[s] += weeklyReward * pool.suppliedOf(s) / total;
    }
    epochEnd += 1 weeks;
}
```

## Attack path

1. Honest suppliers hold 5,000,000 USDC; the week's reward is 120,000 FTH.
2. After the epoch ends, the attacker flash-borrows 45,000,000 USDC elsewhere and supplies it.
3. They call `distribute()` and are credited 90% of the reward, then withdraw and repay.

## Impact

The attacker takes 108,000 FTH (about 90,000 USD) each week for the cost of a flash-loan fee, and honest suppliers receive 10% of what they earned.

## Proof of concept

`test_snipeDistribute` performs the flash loan and asserts the attacker's `accrued` equals 108,000e18.
