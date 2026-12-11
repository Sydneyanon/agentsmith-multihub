# Tidewater Bridge audit

## Overview

Tidewater is a lock-and-mint bridge that moves ERC20 tokens from Ethereum mainnet to two EVM rollups and back. A transfer is attested by a guardian committee and delivered on the destination chain by any executor, who submits the message and the guardian signatures to `MessageExecutor`.

A guardian upgrade, which replaces the per-guardian ECDSA checks in `GuardianSet` with a single aggregated signature, is scheduled to be activated a few weeks after launch.

## Scope

| File | nSLOC |
|---|---|
| `src/TidewaterPortal.sol` | 318 |
| `src/MessageExecutor.sol` | 196 |
| `src/GuardianSet.sol` | 141 |
| `src/WrappedToken.sol` | 74 |
| **Total** | 729 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: 5-of-8 multisig. Can pause the portal and the executor and rotate the guardian set. Trusted.
- **Guardians**: 13 of 19 must sign each message. Assumed honest.
- **Executor**: Anyone holding valid guardian signatures. Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet and two EVM-equivalent rollups.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Standard ERC20s with 6 to 18 decimals added to the allowlist by the owner. No fee-on-transfer or rebasing tokens.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: The owner is trusted. The daily rate limit is set between 100k and 5M USD.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Guardians run an off-chain watcher that signs lock events after 64 confirmations. Executors are permissionless.

**Q: Is the codebase expected to comply with any EIPs?**

A: `WrappedToken` should comply with ERC20 and ERC2612.

## Known issues

The team is aware of the following.

1. **Tokens above 18 decimals.** Tokens with more than 18 decimals cannot be bridged; `lock` reverts for them. This is intended.

2. **Daily rate limit resets at a fixed boundary.** The rate-limit window resets at 00:00 UTC instead of sliding, so up to twice the daily limit can cross around the boundary. Accepted.

3. **Messages delivered through retryMessage can be executed again.** When the first delivery of a message fails (for example because the recipient contract reverts), the message can later be delivered with `retryMessage`. The retry path never marks the message hash as consumed, so the same message can afterwards be executed a second time with its original guardian signatures, minting the transfer twice. We accept this double mint for launch; the owner monitors supply and can pause the executor. This acceptance holds only for submissions received before the guardian upgrade is activated.

4. **Executor tips are kept on failure.** If delivery fails, the tip paid to the executor is not refunded. Accepted.
