# Glyph Collectibles audit

## Overview

Glyph is a 10,000-item generative NFT collection. Traits are assigned at mint by `mintAndReveal`, which derives a seed and maps it to a rarity table. Rare traits trade at many times the floor.

## Scope

| File | nSLOC |
|---|---|
| `src/GlyphNFT.sol` | 177 |
| `src/TraitTable.sol` | 140 |
| `src/MintSale.sol` | 96 |
| **Total** | 413 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Starts the sale and withdraws proceeds. Trusted.
- **Minters**: Untrusted; may be contracts.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: ETH for mint payment.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Mint price fixed at 0.05 ETH; 5 per wallet per transaction.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: ERC721 and ERC2981.

## Known issues

All issues listed in this section are ineligible for rewards.

1. **Mint randomness can be rerolled.** `mintAndReveal` derives traits from `blockhash(block.number - 1)` and `msg.sender`, and the traits are set in the same call as the mint, so a contract minter can check the result and revert unless it gets a rare trait, repeating until it does. Accepted.

2. **Royalty is not enforced.** ERC2981 royalties are advisory only.

3. **Owner withdraws proceeds at any time.** Trusted.

4. **Metadata hosted off-chain.** Images are served from a gateway that could go down.
