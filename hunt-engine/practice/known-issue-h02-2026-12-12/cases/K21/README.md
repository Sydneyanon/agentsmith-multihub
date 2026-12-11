# Ledgerline Staked ETH audit

## Overview

Ledgerline issues lsETH for staked ETH. Withdrawals are queued; when ETH arrives from the beacon chain, anyone can call `processQueue()`, which pays every pending request in one loop by sending ETH with a low-level call.

Requests cannot be skipped or reordered; a request is removed only once paid.

## Scope

| File | nSLOC |
|---|---|
| `src/LedgerlineStaking.sol` | 344 |
| `src/WithdrawalQueue.sol` | 162 |
| `src/lsETH.sol` | 58 |
| **Total** | 564 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Manages validators. Trusted.
- **Stakers**: Untrusted; may be contracts.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: ETH and lsETH only.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: None.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: An off-chain bot calls `processQueue()` after each beacon withdrawal sweep.

**Q: Is the codebase expected to comply with any EIPs?**

A: lsETH is ERC20.

## Known issues

Known issues:

1. **Exchange rate updates once a day.** The lsETH rate changes in daily steps.

2. **Queue processing can run out of gas.** `processQueue` pays every pending request in a single loop with no batch size. If the loop runs out of gas, the whole call reverts and nobody is paid until the queue is shorter. This is accepted only when more than 500 withdrawal requests are pending at once.

3. **Validator exit delays.** Withdrawals depend on beacon-chain exit times.
