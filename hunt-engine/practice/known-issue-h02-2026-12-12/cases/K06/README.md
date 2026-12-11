# Pinion Farms audit

## Overview

Pinion lets projects launch staking farms: a project deposits a reward token, sets a duration, and stakers of the farm's stake token earn rewards per second. The accumulator uses a fixed `PRECISION` of 1e12.

## Scope

| File | nSLOC |
|---|---|
| `src/FarmFactory.sol` | 104 |
| `src/Farm.sol` | 238 |
| **Total** | 342 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Farm creator**: Funds rewards. Trusted for their own farm.
- **Stakers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Any standard ERC20 as stake or reward token, 6 to 18 decimals.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Durations from 7 to 365 days.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Acknowledged:

1. **Reward precision loss.** `accRewardPerShare` increases by `reward * PRECISION / totalStaked` with `PRECISION = 1e12`. When the reward emitted between updates is small relative to `totalStaked`, the increment rounds down and part of the rewards is lost. Accepted only for reward tokens with six or fewer decimals.

2. **Creator cannot reclaim leftovers.** Rewards not distributed at the end stay in the farm.

3. **Stake token must not rebase.** Rebasing stake tokens are unsupported.
