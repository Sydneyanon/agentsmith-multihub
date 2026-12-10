# Judging rules pasted to every gate judge (Code4rena, contest 2025-07-gte-clob)

Sources, in order of precedence:
1. The contest README (code-423n4/2025-07-gte-clob, scope commit 92a8839), copied VERBATIM below: awards, important
   notes, automated findings / publicly known issues, areas of concern, invariants, trusted roles. The 4naly3er report
   and the two prior Zellic audits are readable in `known-sources/`.
2. Code4rena's severity categorization: copied from this repo's earlier rules files, written FROM MEMORY
   (docs.code4rena.com was not fetched), and marked as such.

## 1. Contest README (verbatim excerpts)

# GTE Spot CLOB and Router audit details
- Total Prize Pool: $63,250 in USDC
  - HM awards: up to $57,600 in USDC
    - If no valid Highs or Mediums are found, the HM pool is $0
  - QA awards: $2,400 in USDC
  - Judge awards: $3,000 in USDC
  - Scout awards: $250 in USDC
- [Read our guidelines for more details](https://docs.code4rena.com/competitions)
- Starts July 23, 2025 20:00 UTC 
- Ends August 6, 2025 20:00 UTC 

**❗ Important notes for wardens** 
1. A coded, runnable PoC is required for all High/Medium submissions to this audit. 
  - This repo includes a basic template to run the test suite under the `test/c4-poc` folder.
  - PoCs must use the test suite provided in this repo. For more information, **consult the `Creating a PoC` chapter of this document**.
  - Your submission will be marked as Insufficient if the POC is not runnable and working with the provided test suite.
  - Exception: PoC is optional (though recommended) for wardens with signal ≥ 0.68.
2. Judging phase risk adjustments (upgrades/downgrades):
  - High- or Medium-risk submissions downgraded by the judge to Low-risk (QA) will be ineligible for awards.
  - Upgrading a Low-risk finding from a QA report to a Medium- or High-risk finding is not supported.
  - As such, wardens are encouraged to select the appropriate risk level carefully during the submission phase.

## Automated Findings / Publicly Known Issues

The 4naly3er report can be found [here](https://github.com/code-423n4/2025-07-gte-clob/blob/main/4naly3er-report.md).

_Note for C4 wardens: Anything included in this `Automated Findings / Publicly Known Issues` section is considered a publicly known issue and is ineligible for awards._

### CLOB Fill Rounding

On CLOB fill, filled amounts are rounded down to the nearest lot. FOK fill orders *should* not revert if only the amount rounded off is left unfilled, and the user is not charged for the dust. How we state we handle it may have valid issues to target in case any severe loss or otherwise unintended consequence can be demonstrated.

### Transient Transaction Limit Error in Amendments

A finding was erroneously disclosed during the code walkthrough that was provided while the contest was ongoing. This finding relates to how the transient limit "maximum limit orders placed per transaction" is not properly incremented during `amend()` invocations.

As this vulnerability was publicly disclosed, it should be considered out-of-scope. Any submissions that were created prior to the dissemination of the code walkthrough will be considered in-scope.


[... Overview/Links/Scope omitted ...]

# Additional context

## Areas of concern (where to focus for bugs)

### Rounding / Overflows

Any form of rounding / overflow with regards to order filling / order amendment that can result in someone erroneously receiving more tokens than they deserve is unacceptable. Neither party in a trade, taker nor maker, should end up with more tokens than either had available to match.

### Denial-of-Service Attacks

The main type of DOS we are worried about is Order Flooding. Order Flooding is when someone crowds either the top, or a distant price in the book with many orders that would take many transactions to clear, thus slowing down everyone's ability to price the book equally to the broader market. We currently implement a minOrderSize and maxLimitsPlacedPerTx to combat this, but we do not have admin cancel. 

We are mulling the idea of allowing admin cancels so long as the orders being cancelled are under a certain % of the spot oi, or far enough away from top of book, but its not in scope to discuss the viability of this.

We want to make sure that our intended goal of 1) not letting non-whitelisted callers place more limits in a txn than the min setting and 2) enforcing minLimitOrderAmountInBase both cannot be manipulated. Auditors should focus on breaking these assumptions, and we can focus on the viability of our DOS protection as a whole vs adding an admin cancel

## Main invariants

### Token Balance

For a given token (`T`) and all markets (`M`) it is either the base or quote asset of, the balance of the AccountManager.sol (`AM`) must be equal to: 

> (T's feesAccrued in AM) + (account balances of T in AM) + (all open orders in all Ms that are selling T, converted to quote amount if is that M's quote token)

### Access Control

For functions guarded by an operator approval check, only the "account", or a caller who has been approved by the account for that operator role required should be able to call the function

## All trusted roles in the protocol

All described roles are expected to be multi-signature wallets or automated smart contracts with on-chain risk parameters for the foreseeable future.

| Role                                | Description                       |
| --------------------------------------- | ---------------------------- |
| `MARKET_CREATOR`                             | Can create CLOB markets                       |
| `MAX_LIMITS_PER_TX_SETTER` | Can configure maximum limits per transaction of a CLOB |
| `TICK_SIZE_SETTER` | Can configure the tick size of a CLOB |
| `MIN_LIMIT_ORDER_AMOUNT_SETTER` | Can set the minimum limit order amount of a CLOB |
| `FEE_TIER_SETTER` | Can set the spot account fee tiers |
| `MAX_LIMITS_EXEMPT_SETTER` | Can configure the accounts that are exempt from maximum limits |
| Owner (`CLOBManager`)                         | All of the above capabilities                |
| `FEE_COLLECTOR` / Owner (`AccountManager`) | Can collect accrued fees |


## 2. Code4rena severity categorization (FROM MEMORY, not fetched)

- **High (3)**: Assets can be stolen/lost/compromised directly (or indirectly if there is a valid attack path that does not have hand-wavy hypotheticals).
- **Medium (2)**: Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements.
- **QA / Low (1)**: Assets are not at risk: state handling, function incorrect as to spec, issues with comments. (Low findings submitted as H/M are downgraded to QA.)
- Governance / centralization risks (admin privileges) are reported in QA; an issue that requires a trusted role to act maliciously or wrongly is generally invalid or QA unless the README says the role is untrusted in that respect.
- Loss of fees / yield, or a temporary denial of service: usually Medium if it is material and not trivially recoverable; otherwise QA.
- Speculation on future code, or issues that depend on a future integration not in scope, are invalid.
- Findings already listed as known (README "Publicly known issues", bot/V12 findings) are out of scope.
- Duplicates are grouped by root cause; the judge may give partial credit (25/50/75%) to duplicates with incomplete impact.
- See the README's important notes above for the PoC requirement.

