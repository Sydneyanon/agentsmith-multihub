# Gavel Auctions audit

## Overview

Gavel runs Dutch auctions for token sales. A seller sets a start price, a reserve price and an end time; the price falls linearly from start to reserve over the auction, and the first buyer to call `buy` pays the current price.

## Scope

| File | nSLOC |
|---|---|
| `src/DutchAuction.sol` | 198 |
| `src/AuctionFactory.sol` | 81 |
| `src/PriceCurve.sol` | 47 |
| **Total** | 326 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets the protocol fee (at most 1%). Trusted.
- **Sellers and buyers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Any standard ERC20 as the sold token; USDC or WETH as payment.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Protocol fee at most 1%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

The following are known:

1. **Seller can cancel before the first bid.** A seller can cancel an auction and recover the tokens at any time before a sale.

2. **Price keeps falling after the end time.** `PriceCurve.currentPrice` does not stop at `reservePrice` once `endTime` has passed; it keeps decreasing linearly and reaches zero, so a buyer who waits can purchase below the reserve and the seller receives less than the minimum they set. Found in our earlier review by Ironbark Audits; acknowledged.

3. **Block timestamp granularity.** The price only changes once per block.
