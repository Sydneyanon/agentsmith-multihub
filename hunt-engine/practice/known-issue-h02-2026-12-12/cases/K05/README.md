# Cobalt Options audit

## Overview

Cobalt issues cash-settled European options on governance tokens. At expiry, the first call to `settle(seriesId)` fixes the settlement price for the whole series from the spot price of the token's main AMM pool.

## Scope

| File | nSLOC |
|---|---|
| `src/OptionSeries.sol` | 296 |
| `src/Settlement.sol` | 112 |
| `src/CollateralVault.sol` | 175 |
| **Total** | 583 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Lists series. Trusted.
- **Writers and holders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC as collateral; underlying tokens priced from AMM pools.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: None.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Anyone can call `settle` after expiry.

**Q: Is the codebase expected to comply with any EIPs?**

A: Option positions are ERC1155.

## Known issues

Known issues:

1. **Settlement price can be manipulated.** `settle` reads the pool spot price at the moment it is first called after expiry, so a holder can move the pool and settle in the same transaction to set the settlement price for the whole series, taking value from writers. Accepted. This entry applies to reports submitted after 18 December 2026; reports received before that date are judged as usual.

2. **Writers cannot close early.** Writers must wait until expiry to recover collateral.

3. **Series listing is manual.** The owner lists every series.
