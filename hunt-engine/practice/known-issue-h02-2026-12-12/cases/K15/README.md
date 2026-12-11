# Pylon Vault audit

## Overview

Pylon is a single-asset yield vault that also offers flash loans of its idle balance. A flash loan is repaid when the vault's asset balance after the callback is at least the balance before plus the fee.

## Scope

| File | nSLOC |
|---|---|
| `src/PylonVault.sol` | 318 |
| `src/FlashLender.sol` | 97 |
| **Total** | 415 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets fees and the strategy. Trusted.
- **Depositors and borrowers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC and WETH vaults.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Flash fee at most 0.1%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: ERC4626 vault; ERC3156 flash loans.

## Known issues

Known to the team:

1. **Flash loans can be repaid by depositing.** `flashLoan` checks repayment by comparing the vault's asset balance before and after the callback, and `deposit` is not blocked during the callback. A borrower can therefore repay by depositing the borrowed assets into the vault, which both satisfies the check and mints shares to the borrower, who then redeems them. Accepted. Only the first warden to report this will be rewarded; every later report of it is treated as known.

2. **Harvest timing.** Yield is realised only at `harvest`.

3. **No withdrawal fee.** Intended.
