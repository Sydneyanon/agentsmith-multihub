# Reviewer C notes (K2, sub-scope kinetic-router / a-token / debt-token)

- Proofs: tests/c4/src/hunt_c.rs (one `mod hunt_c;` line appended to tests/c4/src/lib.rs). Helpers: real_irs (RAY-scaled rate strategy), new_reserve_irs, warp, c_fuzz_run.
- V12 already lists most single-function bugs (106 titles; index in the README section 'V12 findings'). Checked before filing: swap_collateral MAX_USER_RESERVES bypass is V12 #44588, so A-04 (same bitmap cap, other entry point) is close to it.
- README known issue says liquidation_call only works up to ~6-7 reserves per user while MAX_USER_RESERVES is 15: 'too many reserves to liquidate' claims are likely judged known.
- A-01 follow-up: the amounts stranded in the router cannot be taken by a later user (swap output is measured by balance difference, dex.rs:409-447; flash loans repay to the aToken) and there is no sweep function in router.rs, so they are locked, not stolen.
- execute_liquidation depends on flash-loan conditions of the debt reserve: idle liquidity >= debt_to_cover (C-01), flashloan_enabled bit, reserve not paused, treasury set. A reserve with flash loans switched off cannot be flash-liquidated (not tested; same root as C-01).
- Same-asset two-step liquidation: prepare accepts it, execute always fails FlashLoanNotRepaid because the seized collateral leaves the same aToken (C-S01).
- receive_a_token path: the liquidator transfer also uses ray_div_down and reverts on zero scaled amount; with treasury unset the fee is simply not taken.
- Liquidation in receive_a_token mode leaves up to ~2 scaled units of collateral with the borrower while clearing the collateral bit; cap-triggered bad-debt burn can leave up to 2 scaled debt units with the borrow bit cleared (dust, seen in reading, not reproduced by the fuzz run).
- Fuzz run (hunt_cs05, 2 seeds x 320 steps in the kept test; 5 seeds were run while exploring): sums, conservation, index floor and 'no user op takes own HF below 1' all held. Liquidations rarely succeed in random runs (MIN_LEFTOVER_BASE = $1000 and close-factor checks reject most random amounts); 2 of 9 successful liquidations lowered the borrower's HF (V12 'Worsening liquidations create bad debt').
- MIN_LEFTOVER_BASE ($1000) makes partial liquidation of positions below about $2000 revert; they must be closed in full (V12 'Dust leftover check unconditionally panics').
- authorize_as_current_contract entries in swap.rs:226-300 and a-token transfer_underlying_to are followed by a direct call from the same contract, so they are not needed; no untrusted contract is called afterwards in the same frame.
- Flash loan with the same asset listed twice: both premiums must be paid (second verify runs after the first premium left the aToken); no bypass.
- Debt-token transfer/approve are disabled; aToken burn/mint entry points are disabled; only the router (pool_address) can call the scaled functions.
- Not reached for lack of budget: the oracle contract's circuit-breaker behaviour as seen by the router, Soroswap/Aquarius adapters against deps-docs, incentives accounting beyond A-05, TTL expiry paths (V12 has many).
