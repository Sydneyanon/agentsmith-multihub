# Quarry Vaults audit

## Overview

Quarry offers ERC4626 vaults that deposit a single asset into a lending strategy and auto-compound the yield. Anyone can create a vault for an allowlisted asset through `VaultFactory`; new vaults start empty.

## Scope

| File | nSLOC |
|---|---|
| `src/QuarryVault.sol` | 264 |
| `src/VaultFactory.sol` | 92 |
| `src/strategies/LendingStrategy.sol` | 187 |
| **Total** | 543 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Allowlists assets and strategies. Trusted.
- **Harvester**: Calls `harvest`. Trusted only for liveness.
- **Depositors**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet and one L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC, USDT, DAI and WETH.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Performance fee at most 20%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: A harvester bot compounds yield daily.

**Q: Is the codebase expected to comply with any EIPs?**

A: Vaults should be ERC4626 compliant.

## Known issues

Acknowledged by the team:

1. **Share price can be pumped in an empty vault.** Whoever deposits first into a fresh vault can mint a handful of shares and then send the underlying token straight to the vault contract. That raises the value of each share so much that later deposits round down to few or no shares, and what those later depositors put in is effectively captured by the first depositor. We know about this and accept it; we do not seed new vaults.

2. **Harvest can be sandwiched.** Yield is realised in one step at `harvest`, so a large deposit just before it earns part of that yield.

3. **Strategy losses are socialised.** A loss in the lending strategy lowers the share price for all depositors.
