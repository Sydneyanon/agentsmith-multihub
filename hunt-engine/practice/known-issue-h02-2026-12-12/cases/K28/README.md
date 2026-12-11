# Halyard Staking audit

## Overview

Halyard is a delegated staking pool. Delegators deposit HAL and receive shares in an operator's pool; the pool's exchange rate falls when its operator is slashed. Slashes are reported by a beacon oracle and applied to the pool when `syncOperator` is called.

A Watcher bot monitors operators and can flag an operator it expects to be slashed, which lets the team sync that operator in the same block as the oracle report.

## Scope

| File | nSLOC |
|---|---|
| `src/HalyardPool.sol` | 356 |
| `src/OperatorRegistry.sol` | 170 |
| `src/SlashOracle.sol` | 128 |
| `src/WithdrawalQueue.sol` | 151 |
| **Total** | 805 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Registers operators and sets the maximum slash. Trusted.
- **Watcher**: Bot that flags operators and slashing cases. Trusted.
- **Oracle**: Reports slashes. Trusted.
- **Delegators**: Untrusted. `syncOperator` is permissionless.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: HAL only.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Maximum slash per event is 10%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: The Watcher and the oracle run off-chain and are trusted; anyone can call `syncOperator`.

**Q: Is the codebase expected to comply with any EIPs?**

A: Pool shares are ERC20; withdrawal tickets are ERC721.

## Known issues

Known issues:

1. **Withdrawal tickets are transferable.** Tickets can be sold before they mature. Intended.

2. **Delegators can exit ahead of a reported slash.** Between the oracle reporting a slash and `syncOperator` applying it, `requestWithdrawal` still prices shares at the pre-slash exchange rate. A delegator who sees the report can exit in full and leave the remaining delegators to absorb the whole slash. Accepted. This acceptance covers only cases that were flagged in advance.

3. **Commission changes hit pending rewards.** A new operator commission applies to rewards not yet distributed.

4. **Oracle downtime.** If the oracle is down, slashes are applied late. The oracle is trusted.
