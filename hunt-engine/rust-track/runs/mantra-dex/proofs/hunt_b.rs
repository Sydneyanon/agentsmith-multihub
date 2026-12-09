// Hunt reviewer B: pool-manager proofs. Reuses reviewer A's harness `H` (read-only).
#![allow(clippy::unwrap_used, dead_code)]

use amm::pool_manager::PoolType;
use cosmwasm_std::coin;
use cw_multi_test::Executor;

use super::hunt_a::{big_balances, zero_fees, H};

/// B-01: `amp` for a StableSwap pool is never validated in create_pool (manager/commands.rs,
/// PoolType::StableSwap { amp } is stored verbatim). A pool created with amp = 0 is accepted,
/// but the very first provide_liquidity calls compute_d -> compute_next_d, where
/// ann = amp*n_coins = 0 and `ann.checked_sub(1)?` returns None, which is `.unwrap()`ed
/// (helpers.rs:775 / :739) and panics. The pool is permanently unusable: no one can ever deposit.
/// Because pool identifiers are a global namespace protected by PoolExists, an attacker can
/// permissionlessly create the pool with a desired identifier and amp=0, bricking it for everyone.
#[test]
fn hunt_b01_stableswap_amp_zero_bricks_pool() {
    let mut h = H::new(big_balances());
    // creating the stable pool with amp = 0 succeeds (no validation)
    let p = h.create_pool(
        0,
        &["uwhale", "uluna"],
        vec![6, 6],
        zero_fees(),
        PoolType::StableSwap { amp: 0 },
        "amp0",
    );
    // the first liquidity provision panics inside compute_d (checked_sub(1) on 0 -> None -> unwrap)
    let reverted = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        h.provide(
            1,
            &p,
            vec![coin(1_000_000, "uwhale"), coin(1_000_000, "uluna")],
            None,
            None,
            None,
        )
        .is_err()
    }))
    .unwrap_or(true);
    assert!(reverted, "amp=0 pool should brick the first deposit");

    // sanity: the identifier is now taken and cannot be re-created as a healthy pool
    let mut h2 = h;
    let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        h2.app
            .execute_contract(
                h2.users[0].clone(),
                h2.pm.clone(),
                &amm::pool_manager::ExecuteMsg::CreatePool {
                    asset_denoms: vec!["uwhale".to_string(), "uluna".to_string()],
                    asset_decimals: vec![6, 6],
                    pool_fees: zero_fees(),
                    pool_type: PoolType::StableSwap { amp: 100 },
                    pool_identifier: Some("amp0".to_string()),
                },
                &[coin(1000, "uusd"), coin(8888, "uom")],
            )
            .is_err()
    }))
    .unwrap_or(true);
    assert!(res, "the bricked identifier cannot be reclaimed (PoolExists)");
}
