# Anchor StableSwap audit

## Overview

Anchor is a stableswap AMM for pegged assets. The amplification coefficient `A` can be changed by the owner only through a ramp: `rampA(target, endTime)` moves `A` linearly over at least 7 days, and `A` is interpolated on every swap.

## Scope

| File | nSLOC |
|---|---|
| `src/AnchorPool.sol` | 432 |
| `src/StableMath.sol` | 211 |
| `src/LPToken.sol` | 66 |
| **Total** | 709 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Ramps `A` and sets fees. Trusted.
- **LPs, traders and arbitrageurs**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC, USDT and DAI.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: `A` between 10 and 5,000; ramps of at least 7 days and at most 10x.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: LP token is ERC20.

## Known issues

Known issues:

1. **Admin fee rounding.** Admin fees round down by up to 1 wei per swap.

2. **Arbitrage against the moving curve during an A ramp.** While the owner ramps `A`, the curve changes block by block. Arbitrageurs can unbalance the pool, wait for `A` to move, and trade it back on the new curve, extracting value from LPs. Accepted; ramps are announced in advance.

3. **Depeg exposure.** LPs bear the loss if one asset depegs.
