# Atelier Market audit

## Overview

Atelier is an NFT marketplace with fixed-price listings and bundle listings that sell several tokens for one price. Royalties are read through ERC2981 `royaltyInfo` and paid at sale time.

Collections can opt into enforced royalties, which blocks listing them on venues that skip royalty payment.

## Scope

| File | nSLOC |
|---|---|
| `src/AtelierExchange.sol` | 388 |
| `src/BundleBook.sol` | 161 |
| `src/RoyaltyRouter.sol` | 97 |
| `src/CollectionRegistry.sol` | 64 |
| **Total** | 710 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets the protocol fee (at most 2.5%) and manages the registry. Trusted.
- **Sellers and buyers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: WETH for payment; ERC721 and ERC1155 tokens are listed.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Protocol fee at most 2.5%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Orders are signed off-chain and matched on-chain by anyone.

**Q: Is the codebase expected to comply with any EIPs?**

A: ERC2981 for royalties; EIP-712 for orders.

## Known issues

Acknowledged issues:

1. **Listings survive transfers.** A signed listing stays valid if the token leaves and returns to the seller. Sellers should cancel.

2. **Bundle sales pay royalty on the first item only.** In `buyBundle`, `royaltyInfo` is queried for the first token in the bundle only, and that single result is paid on the bundle price. Creators of the other tokens in the bundle receive nothing, so a seller can put a valuable item behind a cheap one with no royalty and avoid the royalty on the valuable item. Accepted. If an instance concerns a collection that has opted into enforced royalties, the judges may weigh it on its own merits.

3. **ERC1155 partial fills round down.** Per-unit prices round down by at most 1 wei.
