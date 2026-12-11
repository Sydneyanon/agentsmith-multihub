# Lotus NFT Lending audit

## Overview

Lotus lends WETH against NFTs at up to 40% of the collection's floor price. The floor price of each supported collection is the most recent sale recorded by `SaleRecorder`, which records every sale on the Lotus marketplace.

Supported collections at launch range from 333 to 10,000 tokens.

## Scope

| File | nSLOC |
|---|---|
| `src/LotusLending.sol` | 331 |
| `src/SaleRecorder.sol` | 88 |
| `src/LotusMarket.sol` | 214 |
| **Total** | 633 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Adds collections and sets LTV. Trusted.
- **Borrowers, lenders and traders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: WETH; ERC721 collateral.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: LTV at most 40%; marketplace fee 2%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: ERC721.

## Known issues

Known issues:

1. **Floor can be set by a wash sale.** The floor price comes from the most recent sale recorded by `SaleRecorder`, so a wash sale between two wallets can set the floor and let a borrower take loans far above what the collateral is worth. Accepted only for collections with fewer than 500 tokens.

2. **Liquidation auctions last 24 hours.** Intended.

3. **Interest is simple, not compounded.** Intended.
