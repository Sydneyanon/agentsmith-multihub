# Fathom Money Market audit

## Overview

Fathom is a money market with a weekly incentive programme. Each week `distribute()` (callable by anyone after the epoch ends) splits that week's FTH rewards among suppliers in proportion to their supplied balance at the moment it runs.

## Scope

| File | nSLOC |
|---|---|
| `src/FathomPool.sol` | 367 |
| `src/IncentiveDistributor.sol` | 152 |
| `src/FlashLoan.sol` | 88 |
| **Total** | 607 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Funds weekly rewards. Trusted.
- **Suppliers, borrowers, flash-loan users**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC, WETH; rewards in FTH.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Weekly reward at most 200,000 FTH.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: `distribute()` is called by a bot or by anyone.

**Q: Is the codebase expected to comply with any EIPs?**

A: Flash loans follow ERC3156.

## Known issues

Known issues:

1. **Flash loan fee is flat.** The 0.05% flash fee does not depend on utilisation.

2. **Reward distribution can be sniped.** `distribute()` splits the epoch's rewards by supplied balances at the moment it runs, so someone can supply a large amount just before the call and withdraw just after, taking a share of rewards they did not earn. Accepted.

3. **Interest model updates need a vote.** Changes to the rate model go through governance.
