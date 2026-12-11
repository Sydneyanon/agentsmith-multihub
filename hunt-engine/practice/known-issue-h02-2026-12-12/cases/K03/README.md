# Commons Treasury audit

## Overview

Commons is a DAO that governs a multi-asset treasury. COM holders vote on proposals; passed proposals are queued in a 48-hour timelock and then executed against the treasury.

Quorum is 4% of supply and the voting period is 5 days.

## Scope

| File | nSLOC |
|---|---|
| `src/CommonsGovernor.sol` | 341 |
| `src/Timelock.sol` | 158 |
| `src/Treasury.sol` | 120 |
| **Total** | 619 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Guardian**: Can cancel queued proposals during the timelock. Trusted, but not expected to watch every vote.
- **COM holders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: COM (18 decimals); the treasury holds USDC, WETH and COM.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Quorum 4%, proposal threshold 0.5%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None; the guardian acts manually.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known to the team:

1. **Votes are weighted by live balance.** `castVote` reads `com.balanceOf(voter)` at the time of the vote rather than a snapshot. Tokens can therefore be moved to a fresh address after voting and vote again on the same proposal. Accepted for now; snapshot voting is planned for v2. The team reserves the right to revisit variants that end in moving treasury funds.

2. **Proposal spam.** Anyone above the threshold can open many proposals at once.

3. **Guardian can cancel.** The guardian can cancel any queued proposal. Trusted.

4. **Quorum counts abstain votes.** Abstain votes count towards quorum. Intended.
