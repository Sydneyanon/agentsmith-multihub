# Cinder Lend audit

## Overview

Cinder is a lending market that accepts the protocol's own CND token as collateral for USDC loans. The CND price is read from a 10-minute TWAP of the CND/WETH pool on an external AMM, combined with a WETH/USD feed.

## Scope

| File | nSLOC |
|---|---|
| `src/CinderMarket.sol` | 389 |
| `src/TwapOracle.sol` | 126 |
| `src/RiskParams.sol` | 58 |
| **Total** | 573 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets collateral factors and the TWAP window. Trusted.
- **Borrowers, lenders, liquidators**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC (debt), CND and WETH (collateral).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: CND collateral factor at most 60%; TWAP window at least 10 minutes.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Liquidation bots run by third parties.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Accepted risks:

1. **CND price can be pushed over the TWAP window.** CND collateral is priced from the 10-minute TWAP of the CND/WETH pool. An actor with enough capital can hold the pool price up across that window, raise the reported value of CND, and borrow more USDC than the collateral is worth, leaving bad debt for lenders when the price returns. We accept this risk.

2. **Liquidation bonus is fixed.** The 8% bonus cannot vary with position size.

3. **WETH feed is trusted.** The WETH/USD feed is assumed fresh and correct.
