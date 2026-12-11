# Brook Staking audit

## Overview

Brook distributes BRK rewards to stakers of the BRK-ETH LP token. Rewards stream at a fixed `rewardRate` per second and are tracked with a `rewardPerTokenStored` accumulator that is updated on every stake, withdraw and claim, and by the public `poke()` function.

## Scope

| File | nSLOC |
|---|---|
| `src/BrookStaking.sol` | 211 |
| `src/RewardEscrow.sol` | 104 |
| **Total** | 315 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Funds reward periods and sets `rewardRate`. Trusted.
- **Stakers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: BRK (18 decimals) and the BRK-ETH LP token (18 decimals).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: `rewardRate` is set so a period distributes its funded amount.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known issues (will not fix):

1. **Reward increments can round to zero.** `rewardPerTokenStored` grows by `rewardRate * dt * PRECISION / totalStaked`, with `PRECISION = 1e6`. When `totalStaked` is large and updates are frequent, each increment rounds down, to zero in the extreme, and the rewards for those intervals are never distributed. Anyone can force updates every block with `poke()`. Accepted; the undistributed BRK stays in the contract.

2. **Escrowed rewards are not transferable.** Rewards vest in `RewardEscrow` for 90 days and cannot be moved before then.

3. **Owner can change rate mid-period.** A new `rewardRate` applies from the next update. Trusted.

4. **No emergency withdraw.** Stakers cannot withdraw while the contract is paused.
