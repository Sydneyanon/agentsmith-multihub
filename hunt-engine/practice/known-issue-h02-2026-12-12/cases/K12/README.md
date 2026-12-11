# Kestrel Lend audit

## Overview

Kestrel is an isolated lending market on an EVM L2. Suppliers deposit USDC and borrowers post ETH as collateral. Liquidators repay part of an unhealthy position's debt and receive collateral plus a 5% bonus; to keep liquidations worth the gas, each liquidation must repay at least `MIN_REPAY` (100 USDC).

There is no minimum borrow size.

## Scope

| File | nSLOC |
|---|---|
| `src/KestrelMarket.sol` | 412 |
| `src/Liquidator.sol` | 133 |
| `src/InterestModel.sol` | 72 |
| **Total** | 617 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets LTV, thresholds and the interest model. Trusted.
- **Borrowers, suppliers and liquidators**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2 with sub-cent gas costs.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC (6 decimals) and WETH (18 decimals) only.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Max LTV 80%, liquidation threshold 85%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Liquidation bots are run by third parties; no keeper is trusted.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

The following have been reviewed by the team.

1. **Interest accrues per second.** Interest is compounded per second, which costs some gas on every action. Intended.

2. **Positions too small to liquidate.** `liquidate` requires `repayAmount >= MIN_REPAY` (100 USDC). A position whose total debt is below 100 USDC can therefore never be liquidated; if its collateral falls in value it becomes bad debt that suppliers absorb. We accept this. Where the bad debt in a report adds up to more than 50,000 USDC, the sponsor will look at that report individually before deciding.

3. **Oracle is trusted.** The ETH price feed is assumed correct and fresh.

4. **Supply cap can be exceeded by interest.** Accrued interest can push total supply slightly above the cap.
