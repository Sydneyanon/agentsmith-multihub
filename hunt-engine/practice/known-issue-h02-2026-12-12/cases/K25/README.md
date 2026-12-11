# Ballot Token audit

## Overview

Ballot is the governance token of a grants DAO. Holders delegate voting power to themselves or to others; delegates vote on grant proposals with the votes delegated to them. Proposals pass with a simple majority and a 3% quorum.

## Scope

| File | nSLOC |
|---|---|
| `src/BallotToken.sol` | 233 |
| `src/GrantsGovernor.sol` | 296 |
| **Total** | 529 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Council**: Can veto passed proposals within 24 hours. Trusted.
- **Holders and delegates**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: BALLOT (18 decimals); grants are paid in USDC.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Quorum 3%; voting period 4 days.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: BALLOT should be ERC20 compliant.

## Known issues

Known issues:

1. **Votes do not follow transferred tokens.** Voting power doesn't move when tokens move. After you delegate, sending the tokens to another wallet leaves your old delegate holding the votes, and the new owner can delegate the same tokens again, so the same tokens can be counted two or more times in a vote. Known; we accept this for this release.

2. **Council veto.** The council can veto any passed proposal. Trusted.

3. **No vote changes.** A vote cannot be changed once cast.
