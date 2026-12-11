# Lumen audit

## Overview

Lumen is an oracle hub plus a margin market built on it. Permissioned reporters sign price rounds off-chain; anyone can relay a signed round to `LumenHub`, which stores the latest round per asset. `MarginMarket` lets users borrow USDC against ETH and a liquid-staking ETH token and liquidates them using hub prices.

On the L2 deployment, rounds are relayed by a community relayer and usually land within 30 seconds, but relaying can lag during congestion.

## Scope

| File | nSLOC |
|---|---|
| `src/LumenHub.sol` | 204 |
| `src/MarginMarket.sol` | 377 |
| `src/libraries/HealthMath.sol` | 96 |
| **Total** | 677 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Timelocked multisig. Adds assets and reporters and sets thresholds. Trusted.
- **Reporters**: Seven permissioned signers; 5 of 7 must sign a round. Trusted.
- **Relayers and liquidators**: Anyone. Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC as the debt asset; ETH and one liquid-staking ETH token as collateral.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Liquidation threshold between 70% and 90%; liquidation bonus between 2% and 10%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Reporters sign every 60 seconds or on a 0.5% deviation. The community relayer is not trusted for liveness.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known and accepted by the team:

1. **Reporter set changes are immediate.** Adding or removing reporters takes effect at once, without a timelock. The owner is trusted.

2. **Liquidations do not check the age of the hub price.** `MarginMarket.liquidate` reads `latestPrice` and ignores the round timestamp. When relaying lags, liquidations can run on a price that is minutes old, so a position that is healthy at the current market price can be liquidated (and an unhealthy one can escape for a while). We accept this. This covers only staleness that has already been reported.

3. **Interest rate kink is fixed.** The kink at 80% utilisation cannot be changed without an upgrade. Intended.

4. **Paused borrowing keeps accruing.** When borrowing is paused, interest still accrues on open debt. Intended.
