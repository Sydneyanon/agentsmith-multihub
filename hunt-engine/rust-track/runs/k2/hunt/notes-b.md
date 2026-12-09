# Reviewer B notes (K2 chain reviewer, sub-scope kinetic-router / a-token / debt-token)

- B-01 is the inverse of A-S01/A-02/V12 'single-asset cap forgives all debt': cleanup looks at ONE debt reserve; a fix for one should handle both (Aave 3.3 _burnBadDebt iterates every borrowed reserve when total collateral is 0).
- B-04 + B-01: a 1-unit collateral cannot be seized while the fee is on (30 bps default), so a dust-only position can never even reach the cleanup branch. Third parties can create such dust and set the collateral bit with an aToken transfer (A-S02 path).
- Same-asset two-step flash liquidation (B-S03) is accepted by prepare_liquidation but execute reverts with FlashLoanNotRepaid: the internal flash-loan balance check catches it because seized collateral leaves the same aToken. Note this is the only case where A-01's missing repayment is caught.
- Soroban forbids contract re-entry (host/frame.rs ContractReentryMode::Prohibited): no flash-loan-callback reentry into router paths that lack the lock (set_user_use_reserve_as_coll, validate_and_finalize_transfer).
- Harness interest is negligible (IRS slope1 not RAY-scaled): accrual-based impacts (stale index B-S05, interest on stranded B-01 debt) show only a few units even after 3 years.
- MIN_CLOSE_FACTOR_THRESHOLD ($2000) and MIN_LEFTOVER_BASE ($1000) are per selected reserve, not per account; checked by hand that some liquidation amount always exists (no hard DoS), so no seen item.
- prepare_liquidation computes HF before update_state of both reserves (stale indices); execute_liquidation recomputes, so only a wasted prepare.
- Config setters (update_reserve_configuration, rate strategy, caps) do not accrue first, but stored rates stay in force until the next action, so no retroactive repricing.
- swap_collateral takes no oracle-based min-out (unlike the liquidation callback's min_swap_output_bps); only the user's min_amount_out protects them (V12 'Swap output is trusted').
- Proof file: tests/c4/src/hunt_b.rs (one `mod hunt_b;` line appended to tests/c4/src/lib.rs). Full k2-c4 suite: 39 passed.
