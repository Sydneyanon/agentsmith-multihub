# Beneficiaries can claim beyond their allocation because elapsed periods are rounded up and uncapped

**Severity:** High

## Summary

`periodsElapsed` uses ceiling division and has no upper bound. A beneficiary claims a full period's share as soon as the schedule starts and, after month 24, keeps receiving a new monthly share every month, paid from tokens funded for everyone else.

## Root cause

The vested amount is `total * periodsElapsed / 24` with no `min(periods, 24)`, and the period count rounds up:

```solidity
function periodsElapsed(uint64 start, uint64 nowTs) internal pure returns (uint256) {
    if (nowTs <= start) return 0;
    return (nowTs - start + PERIOD - 1) / PERIOD; // rounds up, no cap at TOTAL_PERIODS
}

function claim() external {
    Schedule storage s = schedules[msg.sender];
    uint256 vested = s.total * VestingMath.periodsElapsed(s.start, uint64(block.timestamp)) / TOTAL_PERIODS;
    uint256 amount = vested - s.claimed;
    s.claimed = vested;
    sprt.transfer(msg.sender, amount);
}
```

## Attack path

1. The attacker is an ordinary beneficiary with a 2,400,000 SPRT allocation in the published root and opens their schedule.
2. One second after the start, `periodsElapsed` returns 1 and they claim 100,000 SPRT a month early.
3. By month 24 they have claimed the full 2,400,000 SPRT.
4. Each further month `periodsElapsed` returns 25, 26, ... and `claim` pays another 100,000 SPRT.
5. By month 36 they hold 3,600,000 SPRT, 1,200,000 of which was funded for other beneficiaries.

## Impact

The distributor holds exactly 60,000,000 SPRT, the sum of allocations. Over-claims come out of other beneficiaries' schedules; those who claim last find the distributor empty and `claim` reverts. Every beneficiary in the root can do this without any special access, and the loss grows by one monthly share per beneficiary per month.

## Proof of concept

`test_claimPastEnd` warps to month 36, shows the attacker's balance at 3,600,000 SPRT against an allocation of 2,400,000, and shows the last beneficiary's claim reverting for lack of balance.
