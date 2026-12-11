# Riverbend audit

## Overview

Riverbend is a two-token weighted AMM with single-sided joins. The price used to value a single-sided join is a time-weighted average built from observations that anyone can submit through `report()`. New pools run a 14-day bootstrap period with a lower join cap.

Riverbend's first pools are currently running their bootstrap period on a public testnet; mainnet pools will be created after the contest.

## Scope

| File | nSLOC |
|---|---|
| `src/RiverbendPool.sol` | 402 |
| `src/TwapAccumulator.sol` | 117 |
| `src/JoinMath.sol` | 139 |
| `src/PoolFactory.sol` | 85 |
| **Total** | 743 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Creates pools and sets swap fees (at most 1%). Trusted.
- **Reporters**: Anyone may call `report()`. Untrusted.
- **LPs and traders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet and one L2.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Standard 6- and 18-decimal ERC20s chosen at pool creation. No fee-on-transfer tokens.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Swap fee between 0.01% and 1%; the bootstrap join cap is fixed at creation.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: A keeper bot calls `report()` whenever it can; nothing relies on it being honest.

**Q: Is the codebase expected to comply with any EIPs?**

A: LP tokens are ERC20.

## Known issues

Acknowledged:

1. **Bootstrap join cap is per call.** During bootstrap the cap applies per call, so a large join can be split into several calls. Accepted.

2. **Many reports in one block skew the TWAP.** `TwapAccumulator.report` weights each observation by `max(block.timestamp - lastTs, 1)`, so calling `report()` many times within one block gives the current spot price many seconds of weight. An actor who moves the spot price can stack such reports and skew the TWAP used to price single-sided joins, receiving more LP shares than the deposit is worth at the expense of existing LPs. The team accepts this only for reports filed while the pool is in its bootstrap period.

3. **Swap fee rounding.** Swap fees round in the trader's favour by at most 1 wei per swap.
