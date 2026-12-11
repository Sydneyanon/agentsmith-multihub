# Shoal Basket Pools audit

## Overview

Shoal runs stableswap-style basket pools that hold between two and six pegged assets. Swaps solve the invariant `D` and the output balance with Newton's method in `BasketMath`.

The protocol launches with one two-asset pool and one four-asset pool.

## Scope

| File | nSLOC |
|---|---|
| `src/BasketPool.sol` | 398 |
| `src/BasketMath.sol` | 236 |
| `src/PoolRegistry.sol` | 71 |
| **Total** | 705 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Creates pools and sets `A` and fees. Trusted.
- **LPs and traders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC, USDT, DAI and one euro stablecoin; no fee-on-transfer tokens.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: `A` between 50 and 2,000; swap fee at most 0.1%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: LP tokens are ERC20.

## Known issues

The team is aware of these:

1. **Pool creation is permissioned.** Only the owner can create pools.

2. **Newton iterations may stop before converging.** `BasketMath.getD` and `getY` run at most 32 Newton iterations and return the last estimate even if it has not converged. A swap priced from an unconverged value can pay out more than the invariant allows, at LPs' expense. This is accepted only for pools holding two assets.

3. **Virtual price can dip on imbalanced withdrawals.** Single-sided withdrawals pay a fee that can lower the virtual price by a few wei.

4. **No oracle.** Pools expose no price oracle; integrators must not use spot balances.
