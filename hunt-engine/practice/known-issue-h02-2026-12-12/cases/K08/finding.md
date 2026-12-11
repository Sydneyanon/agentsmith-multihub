# Calling poke() every block makes reward increments round to zero, so stakers receive nothing

**Severity:** Medium

## Summary

With a large amount staked, the per-update increment of `rewardPerTokenStored` truncates. A griefer who calls `poke()` in every block makes each increment round to zero, and all rewards for the period stay locked in the contract.

## Root cause

The increment is computed per update with a small `1e6` scale and no remainder carried forward:

```solidity
function _update() internal {
    uint256 dt = block.timestamp - lastUpdate;
    if (totalStaked > 0) {
        rewardPerTokenStored += rewardRate * dt * PRECISION / totalStaked; // PRECISION = 1e6, truncates
    }
    lastUpdate = block.timestamp;
}

function poke() external { _update(); }
```

## Attack path

1. `totalStaked` is 3,000,000 LP tokens (3e24 wei) and `rewardRate` is 0.2 BRK per second (about 17,280 BRK a day).
2. With 2-second blocks, one block's increment is `0.4e18 * 1e6 / 3e24 = 0.13`, which truncates to 0.
3. The griefer calls `poke()` in every block (a few cents each on the target chain); `lastUpdate` advances but every increment is 0.
4. Stakers' `earned()` stays flat for as long as the griefer continues.

## Impact

All 17,280 BRK a day go undistributed for as long as the griefer keeps poking; stakers lose 100% of their rewards. Even without a griefer, ordinary activity every minute or so loses part of every interval to truncation.

## Proof of concept

`test_pokeRoundsToZero` stakes 3e24 LP units, calls `poke()` every block for 1,000 blocks and asserts `earned(staker) == 0` while 400 BRK were emitted.
