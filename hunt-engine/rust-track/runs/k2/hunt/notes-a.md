# Reviewer A notes (K2, sub-scope kinetic-router / a-token / debt-token)

- Strongest item: A-01 (flash liquidation repays once). V12 listed it but marked it Invalid; our PoC shows the loss (aToken underlying unchanged while 700 B debt burned, router keeps 700 B). TSK should decide whether "found by V12" covers V12-invalidated items.
- A-01 and A-02 combine: in execute_liquidation the stranded amount is the (cap-adjusted) flash amount, and the remaining debt is written off.
- Default liquidation protocol fee = flash_loan_premium (storage default 30 bps) applied to debt_to_cover, not to the bonus (liquidation.rs:352-378); a reserve with bonus < fee makes liquidation unprofitable (admin config).
- liquidation_call rejects collateral_asset == debt_asset (validation.rs) but prepare/execute_liquidation do not.
- Test harness IRS slope1 = 4e19 (not RAY-scaled 4%), so interest in Setup is ~1e-8/yr; tests needing interest must warp years or use larger positions.
- Reflector/oracle config cache in router instance storage is permanent until flush (V12 known).
- drop_reserve requires aToken scaled supply 0: anyone can block a drop with a 1000-unit supply (admin-ops griefing, QA).
- set_user_use_reserve_as_coll(false) uses hard-coded HF 1e18 instead of the configured threshold (V12 known 'Configured health-factor threshold is ignored').
- Incentives handle_action errors are swallowed in a-token/debt-token (event only) -> stale reward snapshots (V12 known).
- validate_and_finalize_transfer HF check passes nominal amount while the sender loses ray_div_up(amount) scaled (dust; V12 rounding item).
- Debt-token burn_scaled forces residual scaled debt <= 1 to zero (L-09); V12 'Zero-scaled repay clears debt' / 'Dust cleanup' cover the abuse.
- Self-liquidation with receive_a_token=true and liquidator==user is a plain repay plus fee when the cap is not triggered.
- update_reserve_state / get_current_reserve_data / get_protocol_reserves are public and write indices (V12 'Public accrual cadence manipulation', marked Invalid by V12).
- Proof file: tests/c4/src/hunt_a.rs (one `mod hunt_a;` line appended to tests/c4/src/lib.rs). All 28 c4 tests pass.
