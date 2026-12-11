# Marlin Gate audit details
- Total Prize Pool: $101,000 in USDC
    - HM awards: up to $88,800 in USDC
        - If no valid Highs or Mediums are found, the HM pool is $0
    - QA awards: $4,000 in USDC
    - Judge awards: $7,700 in USDC
    - Scout awards: $500 in USDC
- Starts September 1, 2026 20:00 UTC
- Ends September 18, 2026 20:00 UTC

### Important notes for wardens
1. A coded, runnable PoC is required for all High/Medium submissions to this audit.
    - PoCs must use the test suite provided in this repo.
    - A submission is marked Insufficient if its PoC does not run with the provided suite.
1. Judging phase risk adjustments:
    - High- or Medium-risk submissions downgraded by the judge to Low-risk (QA) are ineligible for awards.
    - Upgrading a Low-risk finding from a QA report to Medium or High is not supported.

## Publicly known issues

_Known issues are listed here. They are acknowledged by the team._

### Proposer bond size

The proposer bond (20 ETH) may be smaller than the value secured by a root. Economic security relies on at least one honest challenger.

### Withdrawal proof double-processing

If the token callback reverts during `Portal.finalize`, the withdrawal's processed flag is rolled back together with the transfer, but the credit recorded in `Escrow.pending` is written by a separate call that is not reverted. The same proof can then be finalised again and the recipient is credited twice against the escrow. This is acknowledged. It does not count where it was finalised past the challenge window; anything raised inside the window is looked at case by case.

### Pauser can halt finalisation

The pauser role can stop `finalize` for up to 14 days.

### Challenge game gas griefing

A challenger can force the proposer to post up to 40 moves.

# Overview

Marlin Gate is an optimistic bridge. Withdrawals from the rollup are proven against a posted state root and can be finalised after a 3-day challenge window in which anyone may raise a challenge against the root.

## Links

- **Previous audits:** listed in `audits/` where published
- **Documentation:** https://docs.marlingate.example
- **Website:** https://marlingate.example

# Scope

### Files in scope

| File | nSLOC |
| ---- | ----- |
| [src/Portal.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/Portal.sol) | 291 |
| [src/RootOracle.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/RootOracle.sol) | 84 |
| [src/ChallengeGame.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/ChallengeGame.sol) | 249 |
| [src/libraries/ProofLib.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/libraries/ProofLib.sol) | 217 |
| [src/libraries/WithdrawalHash.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/libraries/WithdrawalHash.sol) | 296 |
| [src/Escrow.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/Escrow.sol) | 321 |
| [src/BondManager.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/BondManager.sol) | 288 |
| [src/TokenAdapter.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/TokenAdapter.sol) | 379 |
| [src/Pauser.sol](https://github.com/audit-contests/2026-09-marlingate/blob/main/src/Pauser.sol) | 335 |
| **Totals** | **2460** |

### Files out of scope

| File |
| ---- |
| test/** |
| script/** |
| rollup node software |

# Additional context

## Main invariants

- Escrow releases for a route never exceed deposits for that route.
- A withdrawal hash is finalised at most once.
- A root with an unresolved challenge cannot be used for finalisation.

## Trusted roles

- Proposer: bonded, untrusted.
- Challengers: permissionless.
- Pauser (2-of-5): can pause, cannot move funds.
- Upgrade owner (timelock 7 days).

## Running tests

```bash
git clone https://github.com/audit-contests/2026-09-marlingate
cd 2026-09-marlingate
forge install
forge test
```

## Awards and judging

- Severity follows the platform rules.
- Duplicate findings share the award according to the platform's standard formula.
- Findings that depend on a trusted role acting against its description are out of scope.

## Contact

Questions go to the contest channel `#marlingate-audit`. Sponsors answer during European working hours.

