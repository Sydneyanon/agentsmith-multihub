# Osprey Stablecoin audit

## Overview

Osprey issues the OSD stablecoin against ETH in individual vaults. Any OSD holder can redeem OSD for ETH at the oracle price; redemptions are taken from vaults in order of increasing collateral ratio.

Redeemers receive ETH at a 3% discount to the oracle price. The discount is borne by the redeemed vault, which is why redemptions are meant to start from the riskiest vaults.

## Scope

| File | nSLOC |
|---|---|
| `src/VaultManager.sol` | 421 |
| `src/Redemptions.sol` | 188 |
| `src/SortedVaults.sol` | 203 |
| **Total** | 812 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets the minimum collateral ratio. Trusted.
- **Vault owners and OSD holders**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: ETH collateral; OSD (18 decimals).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Minimum collateral ratio 110%.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: OSD is ERC20 and ERC2612.

## Known issues

Known issues:

1. **Stale sorting hint lets redemptions skip the riskiest vaults.** `redeem` accepts a caller-supplied `firstVault` hint and only checks that it is above the minimum ratio, not that it is the lowest. A redeemer can start from a healthy vault and skip riskier ones, so redemptions hit well-collateralised vault owners first. Accepted. Reports of this issue will be paid at half the normal share for their severity.

2. **Redemption fee floor.** The 0.5% minimum redemption fee is fixed.

3. **Oracle trusted.** The ETH/USD feed is assumed correct.
