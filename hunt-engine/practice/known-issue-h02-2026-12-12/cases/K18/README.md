# Bulwark Cover audit

## Overview

Bulwark sells parametric cover against stablecoin depegs. When a claim is assessed, any staker can dispute the assessment by posting a bond. Each claim has a 72-hour review period, followed by a 48-hour appeal window during which disputes can still be opened with a doubled bond.

Bonds of losing disputers fund the bond pool, from which winning disputers are refunded.

## Scope

| File | nSLOC |
|---|---|
| `src/CoverPool.sol` | 289 |
| `src/ClaimManager.sol` | 344 |
| `src/DisputeModule.sol` | 211 |
| **Total** | 844 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Sets the bond size and the assessor list. Trusted.
- **Assessors**: Three addresses that post the initial assessment. Trusted.
- **Arbiter**: Multisig that resolves disputes. Trusted.
- **Stakers and cover buyers**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC for premiums, payouts and bonds.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Base bond 10,000 USDC; the arbiter resolves within 7 days.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Assessors and the arbiter act off-chain and are trusted.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Things the team already knows about. After the contest there is a review period in which wardens can dispute judging decisions.

1. **Arbiter can delay resolution.** The arbiter can take up to 7 days to resolve. It is trusted.

2. **Withdrawn disputes are refunded again at resolution.** `DisputeModule.withdrawDispute` returns the disputer's bond, but `resolveDispute` does not check the `withdrawn` flag and refunds the bond a second time when the assessment is overturned. The extra refunds come out of bonds posted by other disputers. We accept this loss. This entry covers only disputes opened before the review period closes.

3. **Premiums are not prorated.** Cancelling cover early does not refund unused premium.

4. **Single depeg feed.** Claim eligibility reads one price feed, which is trusted.
