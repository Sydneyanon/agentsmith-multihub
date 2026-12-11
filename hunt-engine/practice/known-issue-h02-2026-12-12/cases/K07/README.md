# Weir Router audit

## Overview

Weir is a swap router over concentrated-liquidity pools. A route is a list of hops; for each hop the router passes a price limit derived from the user's slippage setting, so a pool may fill only part of the input when the limit is reached. Slippage is enforced only through these per-hop price limits.

`sweep(token)` lets anyone send tokens held by the router to the caller; the router is not supposed to hold balances between transactions.

## Scope

| File | nSLOC |
|---|---|
| `src/WeirRouter.sol` | 276 |
| `src/RouteLib.sol` | 118 |
| `src/Sweeper.sol` | 34 |
| **Total** | 428 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Can pause the router. Trusted.
- **Users and searchers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet and one L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Any standard ERC20 that has a pool; no fee-on-transfer tokens.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: None beyond pausing.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Issues already acknowledged:

1. **Deadline uses block timestamp.** Validators can shift the deadline check by a few seconds.

2. **Leftover intermediate tokens can be swept.** When a pool consumes less than the full amount passed to a hop, the remainder stays in the router and anyone can take it through `sweep`. The user loses that remainder. Accepted, as amounts are normally small. For routes of three or more hops, the core team keeps the final say over whether a given report is accepted.

3. **Native ETH refunds.** Excess ETH sent with a swap is refunded only on `exactOutput` calls.

4. **No support for rebasing tokens.** Rebasing tokens may leave dust in pools.
