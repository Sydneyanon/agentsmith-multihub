# Tessera Index audit

## Overview

Tessera issues an index token backed by a basket of eight tokens. Once a week, `rebalance()` trades the basket toward target weights through an AMM aggregator, using the oracle price as reference but no minimum output.

## Scope

| File | nSLOC |
|---|---|
| `src/IndexToken.sol` | 205 |
| `src/Rebalancer.sol` | 266 |
| `src/OracleAdapter.sol` | 91 |
| **Total** | 562 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets target weights. Trusted.
- **Holders**: Untrusted. `rebalance()` is permissionless after the weekly time.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Eight large-cap ERC20s.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Weights change by at most 5 points per week.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: A bot calls `rebalance()` weekly, but anyone may.

**Q: Is the codebase expected to comply with any EIPs?**

A: The index token is ERC20.

## Known issues

Acknowledged:

1. **Rebalance trades have no minimum output.** `Rebalancer.rebalance` swaps through the aggregator with `minAmountOut = 0`, so the trades can be sandwiched and the basket receives less than the oracle value. Accepted. This was raised on the sponsor walkthrough call; reports filed before the walkthrough recording went public stay eligible.

2. **Mint and redeem fees.** A 0.1% fee applies to mints and redemptions.

3. **Oracle trusted.** The price feeds are assumed correct.
