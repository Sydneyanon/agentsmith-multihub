# Judging rules pasted to every gate judge (Code4rena, contest 2026-04-k2)

Sources, in order of precedence:
1. The contest README (code-423n4/2026-04-k2, commit 2485e33, 2026-04-17), copied VERBATIM below: awards, important
   notes, V12 findings, publicly known issues, areas of concern, main invariants, trusted roles. The V12 outputs it links
   are in the repo (`K2-V12-Critical-output.md`, `K2-V12-High-output.md`, `K2-V12-Med-Low-output.md`) and ARE readable:
   check them. Prior audits cited by the README are readable as text in `known-issues/` (Halborn Sep 2025, WatchPug rev3).
2. Code4rena's severity categorization and judging criteria. LIMITATION: docs.code4rena.com is blocked from this
   container (proxy refuses the connection, checked 9 Dec 2026), so section 2 is written FROM MEMORY of Code4rena's
   long-standing published definitions, not fetched. It is marked as such.

## 1. Contest README (verbatim excerpts)

# K2 audit details

- Total Prize Pool: $135,000 in USDC
  - HM awards: up to $120,000 in USDC
    - If no valid Highs or Mediums are found, the HM pool is $0
  - QA awards: $5,000 in USDC
  - Judge awards: $9,500 in USDC
  - Scout awards: $500 USDC
- [Read our guidelines for more details](https://docs.code4rena.com/competitions)
- Starts April 17, 2026 20:00 UTC
- Ends May 27, 2026 20:00 UTC

### ❗ Important notes for wardens

1. Since this audit includes live/deployed code, **all submissions will be treated as sensitive**:
   - Wardens are encouraged to submit High-risk submissions affecting live code promptly, to ensure timely disclosure of such vulnerabilities to the sponsor and guarantee payout in the case where a sponsor patches a live critical during the audit.
   - Submissions will be hidden from all wardens (SR and non-SR alike) by default, to ensure that no sensitive issues are erroneously shared.
   - If the submissions include findings affecting live code, there will be no post-judging QA phase. This ensures that awards can be distributed in a timely fashion, without compromising the security of the project. (Senior members of C4 staff will review the judges’ decisions per usual.)
   - By default, submissions will not be made public until the report is published.
   - Exception: if the sponsor indicates that no submissions affect live code, then we’ll make submissions visible to all authenticated wardens, and open PJQA to SR wardens per the usual C4 process.
   - [The "live criticals" exception](https://docs.code4rena.com/awarding#the-live-criticals-exception) therefore applies.
2. A coded, runnable PoC is required for all High/Medium submissions to this audit.
   - This repo includes a basic template to run the test suite, located at [`tests/c4/src/lib.rs`](https://github.com/code-423n4/2026-04-k2/blob/main/tests/c4/src/lib.rs).
   - PoCs must use the `test_submission_validity` test in `tests/c4` as their starting point. Extend that function (or add sibling `#[test]`s in the same file) to demonstrate your finding.
   - Your submission will be marked as Insufficient if the PoC is not runnable and working with the provided test suite.
   - Exception: PoC is optional (though recommended) for wardens with signal ≥ 0.4.
3. Judging phase risk adjustments (upgrades/downgrades):
   - High- or Medium-risk submissions downgraded by the judge to Low-risk (QA) will be ineligible for awards.
   - Upgrading a Low-risk finding from a QA report to a Medium- or High-risk finding is not supported.
   - As such, wardens are encouraged to select the appropriate risk level carefully during the submission phase.

## V12 findings

[V12](https://v12.zellic.io/) is [Zellic](https://zellic.io)'s in-house AI auditing tool. It is the only autonomous auditor that [reliably finds Highs and Criticals](https://www.zellic.io/blog/introducing-v12/). All issues found by V12 will be judged as out of scope and ineligible for awards.

V12 findings can be viewed in the files below, or [here](https://v12.sh/runs/1884/public):
- [Critical severity output](https://github.com/code-423n4/2026-04-k2/blob/main/K2-V12-Critical-output.md)
- [High severity output](https://github.com/code-423n4/2026-04-k2/blob/main/K2-V12-High-output.md)
- [Medium and Low severity output](https://github.com/code-423n4/2026-04-k2/blob/main/K2-V12-Med-Low-output.md)

## Publicly known issues

_Anything included in this section is considered a publicly known issue and is therefore ineligible for awards._

- **Self-liquidation**: Users can liquidate their own positions. This follows Aave V3 precedent and provides a mechanism for users to efficiently unwind positions.
- **Flash liquidation memory budget**: The two-step flash liquidation (`prepare_liquidation` + `execute_liquidation`) with a swap handler exceeds Soroban's 42 MB memory limit at 2+ reserves. Regular `liquidation_call` works up to ~6-7 reserves per user bitmap. This is a known Soroban VM constraint, not a protocol bug.
- **DEX integration**: Depth and liquidity of DEX pools that may impact liquidation is a known issue and is considered risk-parameter related and out of scope.

# Additional context

## Areas of concern (where to focus for bugs)

- **Solvency accounting & interest indices**: Correctness of scaled-balance math, monotonicity of `liquidity_index` and `variable_borrow_index`, rounding direction, and the relationship between `aToken_total_supply_scaled × liquidity_index` and `underlying_balance + total_debt_scaled × borrow_index`.
- **Health factor & liquidation math**: Post-liquidation health factor improvement enforcement, partial vs full liquidation, liquidation bonus calculation, and bad debt socialization via deficit tracking.
- **Oracle safety**: Price cache TTL, staleness rejection, circuit breaker behaviour on large price moves, and the fallback cascade ordering (Manual Override → Custom Oracle → Reflector → Fallback).
- **Flash loan & flash liquidation atomicity**: Premium collection (must always round up), repayment enforcement within the same transaction, and state consistency across the `prepare_liquidation` / `execute_liquidation` split.
- **Bitmap bounds & reserve indexing**: 64-reserve limit enforcement, reserve index collision after reserve drop and re-registration, and `UserConfig` bitmap state transitions across supply / withdraw / borrow / repay.
- **DEX adapter integration**: Slippage bounds (`min_swap_output_bps`), swap-handler whitelist enforcement, and minimum output calculation on both the Aquarius and Soroswap adapters.
- **Admin role separation & upgrades**: Two-step admin transfer, the asymmetry where emergency admin can pause but cannot unpause, per-contract upgrade authority, and the WASM upgrade flow.
- **Reserve caps & debt ceilings**: Supply cap, borrow cap, and minimum-remaining-debt enforcement under concurrent operations, including interactions with interest accrual rounding.
- **Authorization boundaries**: `require_auth()` coverage at every state-changing entry point, repay-on-behalf authorization (`repayer.require_auth()` vs `user.require_auth()`), and emergency admin scope limits.
- **Multi-asset U256 math**: Overflow and precision in `balance × price × oracle_to_wad / decimals` across mixed-decimal assets.

## Main invariants

**Solvency & Accounting**

- **Conservation of value:** For every reserve, `aToken_total_supply_scaled * liquidity_index` must not exceed `underlying_token_balance + total_debt_scaled * borrow_index` (modulo accrued protocol fees)
- **No phantom value creation:** aToken minting/burning must exactly correspond to underlying token deposits/withdrawals. Debt token minting/burning must exactly correspond to borrows/repayments.
- **Supply-debt consistency:** `sum(user_scaled_balances) == total_supply_scaled` for both aToken and debtToken contracts at all times

**Health Factor & Collateralization**

- **Borrowing collateralization:** After any borrow or withdraw, the user's health factor must be ≥ 1.0 WAD (1e18), or the transaction reverts with `HealthFactorTooLow` (Error #8)
- **Liquidation improvement:** After any liquidation, the borrower's health factor must improve (or remain within `LIQUIDATION_HF_TOLERANCE_BPS` = 1 bp tolerance for rounding noise)
- **Liquidation eligibility:** Only positions with health factor < `HEALTH_FACTOR_LIQUIDATION_THRESHOLD` (1.0 WAD) can be liquidated

**Index Monotonicity**

- **Liquidity index is non-decreasing:** `liquidity_index(t+1) >= liquidity_index(t)` - interest always accrues forward
- **Borrow index is non-decreasing:** `variable_borrow_index(t+1) >= variable_borrow_index(t)` - no interest regression
- **Indices never drop below RAY:** Both indices start at `RAY` (1e27) and can only increase

**Authorization**

- **Privileged operations require authorization:** All admin, configuration, and treasury operations require `require_auth()` from the appropriate role
- **Emergency admin asymmetry:** Emergency admin can pause but CANNOT unpause - only pool admin can unpause
- **User operations require user auth:** Supply, borrow, repay, withdraw all require `user.require_auth()` (except repay-on-behalf, which requires `repayer.require_auth()`)

**Flash Loans**

- **Atomicity:** Flash loaned assets must be repaid with premium within the same transaction, or the transaction reverts with `FlashLoanNotRepaid`
- **Premium collection:** Flash loan premium is always collected and rounds UP (`percent_mul_up`) - the protocol never receives less than the expected fee

**Protocol Safety**

- **Pause halts all state-changing operations:** When paused, all user operations (supply, borrow, repay, withdraw, liquidation, flash loan, swap) revert with `AssetPaused`. Read-only queries remain functional.
- **Reserve capacity limits:** Supply and borrow caps are enforced - no reserve can exceed its configured cap
- **Bitmap bounds:** User configuration bitmap supports at most 64 reserves (2 bits per reserve). `reserve_index >= 64` is rejected

## All trusted roles in the protocol

| Role                          | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pool Admin                    | - Initializes and configures reserves (via pool-configurator) <br>- Updates risk parameters: LTV, liquidation threshold, liquidation bonus, reserve factor <br>- Sets supply/borrow caps, min remaining debt, debt ceiling <br>- Sets flash loan premium (max 100 bps) <br>- Sets/changes treasury, incentives, DEX router/factory addresses <br>- Sets swap handler whitelist, reserve whitelists/blacklists, liquidation whitelists/blacklists <br>- Unpauses the protocol (emergency admin cannot) <br>- Proposes new pool admin or emergency admin (two-step transfer) <br>- Upgrades contract WASM <br>- Flushes oracle config cache |
| Emergency Admin               | - `pause()` - halts all user operations <br>- **Cannot** unpause, configure reserves, or perform any other admin action <br>- Rationale: separation ensures a compromised emergency key cannot unilaterally resume operations after an attack                                                                                                                                                                                                                                                                                                                                                                                             |
| Oracle Admin                  | - Adds/removes assets from oracle <br>- Sets manual price override (with expiry timestamp) <br>- Sets custom oracle, fallback oracle, batch oracle per asset <br>- Sets price cache TTL <br>- Configures/resets circuit breaker <br>- Pauses/unpauses the oracle                                                                                                                                                                                                                                                                                                                                                                          |
| Pool Configurator Admin       | - Deploys and initializes new reserves (deploys aToken + debtToken contracts) <br>- Configures collateral parameters <br>- Updates interest rate strategy per reserve <br>- Drops reserves                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Emission Manager (Incentives) | - Configures per-asset reward emissions <br>- Sets emission rate (tokens/second) <br>- Sets distribution end timestamp <br>- Funds reward pool with tokens <br>- Pauses/unpauses incentives                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Treasury Admin                | - Withdraws accumulated protocol fees <br>- Syncs token balances                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Interest Rate Strategy Admin  | - Sets base variable borrow rate <br>- Sets variable rate slope 1 and slope 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Upgrade Admin (per contract)  | - `upgrade(new_wasm_hash)` - replaces contract bytecode <br>- Two-step transfer: `propose_admin` → `accept_admin`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

> **Current holders (all roles):** The deployer key initially holds every role above. The migration target is a Volta 2-of-5 multisig for the pool admin, with a separate key for the emergency admin.


## 2. Code4rena severity categorization (FROM MEMORY, not fetched)

- **High (3)**: Assets can be stolen/lost/compromised directly (or indirectly if there is a valid attack path that does not have hand-wavy hypotheticals).
- **Medium (2)**: Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements.
- **QA / Low (1)**: Assets are not at risk: state handling, function incorrect as to spec, issues with comments. (Low findings submitted as H/M are downgraded to QA; in this contest a downgraded H/M is ineligible for awards, see the README above.)
- Governance / centralization risks (admin privileges) are reported in QA; an issue that requires a trusted role to act maliciously or wrongly is generally invalid or QA unless the README says the role is untrusted in that respect.
- Loss of fees / yield, or a temporary denial of service: usually Medium if it is material and not trivially recoverable; otherwise QA.
- Speculation on future code, or issues that depend on a future integration not in scope, are invalid.
- Findings already listed as known (README "Publicly known issues", bot/V12 findings) are out of scope.
- Duplicates are grouped by root cause; the judge may give partial credit (25/50/75%) to duplicates with incomplete impact.
- This contest requires a coded, runnable PoC for every High/Medium submission (README note 1).

## 3. Awards (FROM MEMORY, not fetched)
HM pool up to $120,000 (README). Each High = 10 points, each Medium = 3 points, multiplied by 0.9^(n-1) and split equally among the
n finders of that issue; the pool is shared by points; the selected report gets a 30% bonus (ignored in our estimates).
