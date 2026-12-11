# Meridian Perps audit

## Overview

Meridian is a perpetual futures exchange with one market per asset. Traders open positions against a shared LP vault. Funding is paid between longs and shorts based on the open-interest skew and is settled on every `updateFunding`, which keepers call at least every 8 hours and which also runs on every trade.

A `Multicall` helper lets a trader act on several markets in one transaction.

## Scope

| File | nSLOC |
|---|---|
| `src/PerpMarket.sol` | 455 |
| `src/FundingModule.sol` | 142 |
| `src/LPVault.sol` | 230 |
| `src/Multicall.sol` | 41 |
| **Total** | 868 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Lists markets and sets maximum leverage. Trusted.
- **Keepers**: Anyone. Untrusted.
- **Traders and LPs**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC as margin.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Maximum leverage 25x; maximum funding rate 0.1% per hour.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Keepers call `updateFunding` and execute orders; no keeper is trusted.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

The team has already looked at the following.

1. **Funding is applied retroactively from the current skew.** `FundingModule.updateFunding` computes the rate from the skew at the moment it runs and applies it to the whole interval since the last update. Skew opened just before an update therefore sets the funding for the entire preceding interval, shifting funding between existing longs and shorts. Accepted. Reports in which a single transaction affects several markets at once will be judged jointly by the sponsor and the judges rather than closed automatically.

2. **Order cancellation fee.** Cancelling a queued order costs a fixed keeper fee.

3. **LP withdrawal delay.** LP withdrawals wait 24 hours. Intended.
