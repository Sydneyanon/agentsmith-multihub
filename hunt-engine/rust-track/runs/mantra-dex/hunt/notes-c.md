# Reviewer C notes (mantra-dex)

- Proof files: contracts/pool-manager/src/tests/hunt_c.rs (one line `pub mod hunt_c;` added to src/tests/mod.rs; re-uses A's harness `H` from hunt_a.rs, read-only) and contracts/farm-manager/tests/hunt_c_farm.rs. No program source changed.
- Leads: none left untested (A-S21 re-tested as C-11 by measuring work, since cw-multi-test has no gas metering).
- C-01: deposits are sorted by denom (aggregate_coins) but pool.assets keeps creation order. A's own tests create pools as [uwhale, uluna] (unsorted). Only the slippage check indexes both lists positionally; share math matches by denom.
- C-06: stable swap has no "-1" in favour of the pool; bonus is ~1 ask unit per swap, worth much more when the ask asset has few decimals or is the scarce side of an imbalanced pool (exploration: zero-fee round trips gained up to ~3,000 offer units in 6/6 pools at 6500:1 imbalance, and ~17 tokens with a 2-decimals scarce ask). The dust loop stops when a swap would return 0 (panic, C-09). Combine with A-04/A-05 for larger effects.
- C-07: non-convergence is sporadic (D oscillates by more than 1e-18), seen from ~1e4:1 imbalance for 18-decimals assets; 6-decimals pools never failed. Only the direction selling the abundant asset fails.
- Farm fuzz (C-S08): with 1-day positions (weight == amount) no over-payment in 12,000 random ops; the E+1 -> E move of the user weight in sync_address_lp_weight_history is harmless because LAST_CLAIMED_EPOCH == E blocks re-claiming E and LAST is only removed together with the weight history.
- sync on claim also runs when the claim is short-circuited (already claimed this epoch): it rewrites the user's E+1 weight to E; no gain found.
- Farm slots: farms with emission 0 and unreachable end epochs never expire (C-S06, known-issue family); a farm with end = u64::MAX panics create_farm for the LP (C-04).
- get_farms_by_lp_denom caps the limit at MAX_ITEMS_LIMIT=100: if the owner sets max_concurrent_farms > 100, create_farm can never see more than 100 farms (limit never reached) and claim only pays the first 100 farms. Owner-config only, not tested.
- assert_farm_asset requires exactly 2 coins when fee denom != farm asset denom even if create_farm_fee.amount == 0 (then farms cannot be created at all with a different denom). Needs fee = 0, which the README says never happens; not tested.
- Config: calculate_weight rejects unlocking_duration outside [86400, 31556926] but update_config/instantiate do not bound min/max_unlocking_duration to that range. Owner-only.
- Pool identifiers may contain '/' (validate_pool_identifier), LP denom becomes factory/<pm>/o.a/b.LP; is_factory_token accepts it. No impact found.
- StableSwap amp = 0 is accepted by create_pool; first deposit then panics in compute_next_d (ann - 1). Creator-only.
- Fee::compute floors: any swap returning fewer than 1/fee units pays no fee (CP too). CP return is floored so no gain there; stable is C-06.
- Emergency unlock (C-10) is the only exit when A-01/A-02/A-11 brick Claim, so those claims also cost the victim all accrued rewards, not only the 10% penalty.
- Router: max_spread applies per hop, minimum_receive is the only end-to-end guard; ReverseSimulateSwapOperations is wrong (C-02) so UIs cannot derive a correct offer from it.
- Rough tokens used: ~260k.
