# Grove Vesting audit

## Overview

Grove holds token grants for a project's contributors in a single shared escrow. Each grant vests linearly over 36 months with a 12-month cliff. A grantee can move their grant to a new wallet with `changeBeneficiary`, for example after a key rotation.

## Scope

| File | nSLOC |
|---|---|
| `src/GroveEscrow.sol` | 248 |
| `src/GrantMath.sol` | 54 |
| **Total** | 302 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Admin**: Creates grants and funds the escrow. Trusted.
- **Grantees**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: Ethereum mainnet.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: GRV only (18 decimals).

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Grants up to 5,000,000 GRV each.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: None.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known:

1. **Cliff is the same for every grant.** All grants share the 12-month cliff.

2. **Moving a grant forgets what was already withdrawn.** If a grantee moves their grant to a new wallet, the new wallet starts as if nothing had been withdrawn yet, so tokens already taken out can be taken again, and the extra comes out of the shared escrow. Known and accepted for this version.

3. **Admin funds the escrow manually.** A late top-up can delay claims. Trusted.

4. **No partial claims.** Claims always withdraw everything vested so far.
