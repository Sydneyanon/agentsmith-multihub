# Corsair Perps audit

## Overview

Corsair is a perpetuals exchange using a pull oracle. Traders queue market orders; any keeper executes a queued order by submitting a signed price, and any price signed within the last 60 seconds is accepted. Trades settle against an LP vault.

## Scope

| File | nSLOC |
|---|---|
| `src/OrderQueue.sol` | 301 |
| `src/PriceVerifier.sol` | 119 |
| `src/CorsairVault.sol` | 257 |
| **Total** | 677 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Lists markets and signers. Trusted.
- **Price signers**: Trusted to sign correct prices.
- **Keepers, traders and LPs**: Untrusted; a trader may run their own keeper.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC as collateral.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Maximum leverage 50x.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Keepers are permissionless and paid a flat fee per execution.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Acknowledged:

1. **Whoever executes an order picks its price.** Whoever executes a queued order gets to choose which signed price from the last minute it fills at. A trader running their own keeper can therefore pick the most favourable recent price for their own orders, and the LP vault pays for it. Raised in the Foxglove Security review; acknowledged, no fix planned.

2. **Keeper fee is flat.** Keepers receive the same fee regardless of gas.

3. **Vault withdrawals wait one epoch.** Intended.
