# Marlin Gauges audit

## Overview

Marlin directs weekly MRL emissions to liquidity gauges by vote. Voters lock MRL for voting power and allocate it across gauges; at each weekly boundary `checkpoint()` freezes that week's totals and emissions follow them.

## Scope

| File | nSLOC |
|---|---|
| `src/GaugeController.sol` | 352 |
| `src/VotingEscrow.sol` | 410 |
| `src/Minter.sol` | 93 |
| **Total** | 855 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Adds gauges. Trusted.
- **Lockers and voters**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: MRL (18 decimals).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Maximum lock 4 years.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Anyone can call `checkpoint()`; a bot does so each week.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known issues:

1. **Late votes count toward the previous week.** If `checkpoint()` has not yet been called after the weekly boundary, `vote` adds weight to the week that has just ended. A voter can see the final tallies of that week and then vote, steering its emissions with information no one else had when voting. Accepted. Reports of this issue qualify for an award only if they come with a runnable PoC against the forked deployment.

2. **Gauge removal keeps votes.** Votes on a removed gauge are not refunded until the next vote.

3. **Lock extension rounding.** Lock ends round down to whole weeks.
