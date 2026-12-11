# Sprout Distributor audit

## Overview

Sprout distributes the SPRT token to early contributors. After off-chain KYC, the team verifies each contributor's allocation and publishes a Merkle root. A contributor proves their leaf once to open a vesting schedule and then claims monthly over 24 periods.

The distributor is funded with exactly the sum of all allocations before the schedule starts.

## Scope

| File | nSLOC |
|---|---|
| `src/SproutDistributor.sol` | 233 |
| `src/VestingMath.sol` | 61 |
| `src/MerkleRegistry.sol` | 88 |
| **Total** | 382 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Posts the Merkle root and funds the distributor. Trusted.
- **Verifier**: Team member who builds the root from verified allocations. Trusted.
- **Beneficiaries**: Untrusted once they are in the root.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: Only SPRT (18 decimals, standard ERC20).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: The root can only be changed before the schedule start.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: KYC and allocation checks happen off-chain; the owner posts the resulting root.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Issues we know about:

1. **Root is frozen after start.** Mistakes in the root found after the start time require a new distributor. Accepted.

2. **No key recovery.** A beneficiary who loses their key loses their allocation.

3. **Claims continue past the end of the schedule.** `VestingMath.periodsElapsed` rounds the elapsed time up to the next whole period and is not capped at 24, so a beneficiary keeps accruing new periods after the schedule ends and can claim more than their allocation, taking tokens funded for other beneficiaries. We accept this. The acceptance extends only to claims the team has already verified.

4. **Leftover tokens are not swept.** Tokens left after all schedules end stay in the distributor until the owner acts.
