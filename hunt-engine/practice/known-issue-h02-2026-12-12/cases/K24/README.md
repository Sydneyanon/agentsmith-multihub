# Ferry Bridge audit

## Overview

Ferry is a burn-and-release bridge deployed at the same address on several chains via CREATE2. Users burn on the source chain and receive a withdrawal voucher signed by the Ferry signer set, which they redeem on the destination chain with `redeem`.

Production deployments: Ethereum mainnet (chain ID 1) and two L2s (chain IDs 8453 and 42161).

## Scope

| File | nSLOC |
|---|---|
| `src/FerryGateway.sol` | 287 |
| `src/VoucherLib.sol` | 76 |
| `src/SignerSet.sol` | 109 |
| **Total** | 472 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Rotates signers and pauses. Trusted.
- **Signers**: 3 of 5 sign vouchers. Trusted.
- **Users**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet and two L2s; local and CI devnets use chain ID 31337.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: FERRY and bridged USDC.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: None.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Signers watch burn events off-chain.

**Q: Is the codebase expected to comply with any EIPs?**

A: Vouchers are EIP-712-like typed data.

## Known issues

Accepted issues:

1. **Signer rotation needs a pause.** Rotating signers requires pausing redemptions.

2. **Vouchers can be replayed on another deployment.** Signed vouchers do not include the chain ID, so a voucher signed for one Ferry deployment can be redeemed again on another deployment that uses the same signer set. This is accepted only between deployments that share a chain ID, i.e. our local and CI devnets.

3. **Expired vouchers.** Vouchers older than 30 days cannot be redeemed; users must request a new one.
