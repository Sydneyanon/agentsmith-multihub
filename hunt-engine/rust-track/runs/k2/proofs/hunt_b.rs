//! Reviewer B proofs (hunt run K2, chain reviewer). Each test PASSES by asserting the odd / bad outcome.
#![allow(dead_code, unused_variables, unused_imports)]

use super::*;
use crate::hunt_a::{
    borrow_bit, coll_bit, fund_and_approve, fund_and_supply, make_handler, new_reserve, set_price, ONE, WAD_,
};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{token, Address, Env, Vec};

// ---------------------------------------------------------------------------------------------
// B-S01: bad-debt cleanup only burns the debt of the reserve being liquidated.
// liquidation.rs:580-612 (and router.rs execute_liquidation:1016-1046) burn and book as deficit
// only `debt_asset`'s remaining debt when the selected collateral is exhausted. When that
// collateral was the borrower's LAST collateral, the borrower's debt in every OTHER reserve stays
// on the books: no collateral bit is left, so liquidation_call cannot touch it
// (InsufficientCollateral from the empty balance cache), and it is never booked as deficit.
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs01_last_collateral_cap_leaves_other_debt_unbooked_and_unliquidatable() {
    let env = Env::default();
    let s = Setup::new(&env);
    let (asset_c, _a_c, debt_token_c) = new_reserve(&s, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &asset_c, 1_000_000 * ONE);

    // borrower: only collateral = 1000 A, debts = 400 B + 400 C
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(400 * ONE), &1u32, &0u32, &s.user);
    s.router.borrow(&s.user, &asset_c, &(400 * ONE), &1u32, &0u32, &s.user);

    // A crashes to $0.30: collateral $300 vs debt $800
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 30 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    // liquidator repays B with collateral A: A is exhausted (cap triggered)
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_b, 1000 * ONE);
    s.router.liquidation_call(&liq, &s.asset_a, &s.asset_b, &s.user, &(400 * ONE), &false);

    let a_a = a_token::Client::new(&env, &s.a_token_a);
    let d_b = debt_token::Client::new(&env, &s.debt_token_b);
    let d_c = debt_token::Client::new(&env, &debt_token_c);
    assert_eq!(a_a.balance(&s.user), 0, "all collateral seized");
    assert_eq!(d_b.balance(&s.user), 0, "B debt burned");
    assert!(s.router.get_reserve_deficit(&s.asset_b) > 0, "B remainder booked as deficit");

    // C debt: still owed by an account with zero collateral, NOT booked as deficit
    let c_debt = d_c.balance(&s.user) as u128;
    std::println!("BS01 C debt left={} C deficit={} B deficit={}", c_debt, s.router.get_reserve_deficit(&asset_c), s.router.get_reserve_deficit(&s.asset_b));
    assert!(c_debt >= 400 * ONE, "C debt untouched");
    assert_eq!(s.router.get_reserve_deficit(&asset_c), 0, "C bad debt never booked");
    let acct = s.router.get_user_account_data(&s.user);
    assert_eq!(acct.total_collateral_base, 0);
    assert!(acct.total_debt_base > 0);
    assert!(!coll_bit(&s, &s.user, &s.asset_a));
    assert!(borrow_bit(&s, &s.user, &asset_c));

    // and nobody can liquidate / clean it: every collateral choice fails
    fund_and_approve(&s, &liq, &asset_c, 1000 * ONE);
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset_c, &s.user, &(100 * ONE), &false).is_err());
    assert!(s.router.try_liquidation_call(&liq, &s.asset_b, &asset_c, &s.user, &(100 * ONE), &false).is_err());

    // the protocol's bad-debt cover mechanism cannot be used for C (deficit is 0)
    let backstop = Address::generate(&env);
    fund_and_approve(&s, &backstop, &asset_c, 1000 * ONE);
    assert!(s.router.try_cover_deficit(&backstop, &asset_c, &(400 * ONE)).is_err(), "cover_deficit(C) refused");

    // time passes: the stranded debt stays on C's books (counted in utilization / supplier interest)
    env.ledger().with_mut(|l| l.timestamp += 3 * 31_536_000);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 30 / 100);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR);
    set_price(&s, &asset_c, PRICE_ONE_DOLLAR);
    s.router.update_reserve_state(&asset_c);
    let c_debt_later = d_c.balance(&s.user) as u128;
    std::println!("BS01 C debt after 3y={}", c_debt_later);
    assert!(c_debt_later >= c_debt);
    assert_eq!(s.router.get_reserve_deficit(&asset_c), 0);
}

#[test]
fn hunt_b01_bad_debt_cleanup_ignores_other_debt_reserves() {
    hunt_bs01_last_collateral_cap_leaves_other_debt_unbooked_and_unliquidatable();
}

// ---------------------------------------------------------------------------------------------
// B-S02: global pause blocks repay and supply (validation.rs validate_repay:399 / validate_supply:63)
// but nothing protects borrowers when it is lifted: unpause (emergency.rs:13-18) has no grace
// period, so a position that became unhealthy while the borrower could not act is liquidatable
// in the very same ledger as the unpause.
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs02_no_grace_period_after_unpause() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(800 * ONE), &1u32, &0u32, &s.user);
    assert!(s.router.get_user_account_data(&s.user).health_factor > WAD_);

    s.router.pause(&s.admin);
    // price moves while paused; HF drops below 1
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 93 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    // borrower tries to save the position: every remedy is blocked by the pause
    let b_tok = token::Client::new(&env, &s.asset_b);
    assert!(s.router.try_repay(&s.user, &s.asset_b, &(200 * ONE), &1u32, &s.user).is_err());
    assert!(s.router.try_supply(&s.user, &s.asset_a, &(500 * ONE), &s.user, &0u32).is_err());

    // admin unpauses; liquidator acts in the same ledger
    let ts = env.ledger().timestamp();
    s.router.unpause(&s.admin);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_b, 1000 * ONE);
    let a_a = a_token::Client::new(&env, &s.a_token_a);
    let coll_before = a_a.balance(&s.user);
    s.router.liquidation_call(&liq, &s.asset_a, &s.asset_b, &s.user, &(800 * ONE), &false);
    assert_eq!(env.ledger().timestamp(), ts);
    let seized = (coll_before - a_a.balance(&s.user)) as u128;
    // borrower loses the liquidation bonus on 400 B (seized value > repaid value)
    let seized_value = seized * 93 / 100;
    std::println!("BS02 seized {} A (value {}) for 800 B", seized, seized_value);
    assert!(seized_value > 800 * ONE + 35 * ONE, "borrower paid a ~5% liquidation bonus");
}

#[test]
fn hunt_b02_no_grace_period_after_unpause() {
    hunt_bs02_no_grace_period_after_unpause();
}

// ---------------------------------------------------------------------------------------------
// B-S03: liquidation_call rejects collateral_asset == debt_asset (validation.rs:503-506), but
// prepare_liquidation / execute_liquidation (router.rs:463-1166) do not: a same-asset flash
// liquidation goes through.
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs03_same_asset_flash_liquidation_prepared_but_not_executable() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_b, &(1000 * ONE), &s.user, &0u32);
    s.router.supply(&s.user, &s.asset_a, &(100 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_a, &(550 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR * 60 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_a, 1000 * ONE);
    // regular path refuses same asset
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &s.asset_a, &s.user, &(50 * ONE), &false).is_err());

    let h = make_handler(&s, &[&s.asset_a], 1, 1);
    let d_a = debt_token::Client::new(&env, &s.debt_token_a);
    let debt_before = d_a.balance(&s.user);
    // prepare accepts the same-asset pair ...
    s.router.prepare_liquidation(&liq, &s.user, &s.asset_a, &s.asset_a, &(50 * ONE), &0u128, &Some(h.clone()));
    // ... but execution reverts (FlashLoanNotRepaid #31: the seized collateral leaves the same aToken
    // whose balance the flash loan checks), so the same-asset liquidation never completes.
    let r = s.router.try_execute_liquidation(&liq, &s.user, &s.asset_a, &s.asset_a, &(env.ledger().timestamp() + 100));
    std::println!("BS03 execute same-asset result: {:?}", r.is_err());
    assert!(r.is_err(), "did not replay: same-asset flash liquidation cannot execute");
    assert_eq!(d_a.balance(&s.user), debt_before);
}

// ---------------------------------------------------------------------------------------------
// B-S04: MAX_USER_RESERVES check in supply (operations.rs:101-107) and borrow (operations.rs:376-383)
// counts the reserve itself: a user already ACTIVE in reserve X (borrowing X) who sits at 15 active
// reserves cannot make a first supply of X, although it would not add a new active reserve.
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs04_max_reserves_check_counts_already_active_reserve() {
    let env = Env::default();
    let s = Setup::new(&env);
    // 13 extra reserves -> 15 in total
    let mut extra: std::vec::Vec<Address> = std::vec::Vec::new();
    for _ in 0..13 {
        let (asset, _, _) = new_reserve(&s, 8000, 8500);
        fund_and_supply(&s, &s.liquidity_provider, &asset, 1_000_000 * ONE);
        extra.push(asset);
    }
    // user: collateral A (big) + tiny collateral in 13 extra reserves = 14 active, then borrows B = 15 active
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    for a in extra.iter() {
        fund_and_supply(&s, &s.user, a, 1 * ONE);
    }
    s.router.borrow(&s.user, &s.asset_b, &(10 * ONE), &1u32, &0u32, &s.user);
    let cfg = s.router.get_user_configuration(&s.user);
    assert_eq!(crate::hunt_a::active_count(cfg.data), 15);
    assert!(borrow_bit(&s, &s.user, &s.asset_b));
    // first supply of B (already active as a borrow) is refused
    let r = s.router.try_supply(&s.user, &s.asset_b, &(10 * ONE), &s.user, &0u32);
    std::println!("BS04 supply into already-active reserve at 15 active: err={}", r.is_err());
    assert!(r.is_err(), "supply into an already-active reserve refused by the max-reserves check");
}

// ---------------------------------------------------------------------------------------------
// B-S05: HF valuation of a collateral reserve uses its STORED liquidity index
// (calculation.rs:241-247, reserve_data.liquidity_index) while debt uses the current index
// (calculation.rs:316-318). V12-known ("Stale collateral indices understate health factor").
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs05_stale_collateral_index_understates_collateral() {
    let env = Env::default();
    let s = Setup::new(&env);
    // make A interest-bearing: bob borrows most of A
    let bob = Address::generate(&env);
    fund_and_supply(&s, &bob, &s.asset_b, 200_000_000 * ONE);
    s.router.borrow(&bob, &s.asset_a, &(80_000_000 * ONE), &1u32, &0u32, &bob);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    env.ledger().with_mut(|l| l.timestamp += 3 * 31_536_000);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR);
    let a_a = a_token::Client::new(&env, &s.a_token_a);
    let fresh = a_a.balance(&s.user) as u128; // uses current index
    let acct = s.router.get_user_account_data(&s.user);
    let reported = acct.total_collateral_base / 100_000_000_000; // base (WAD) per 1e-7 unit at $1
    std::println!("BS05 fresh aToken balance={} HF-valued collateral units={}", fresh, reported);
    assert!(fresh > reported, "collateral valued with stale index");
}

// ---------------------------------------------------------------------------------------------
// B-S06: liquidation.rs:352-378 rounds the protocol fee UP on the (cap-adjusted) debt and then
// requires collateral_amount_to_transfer > protocol_fee_collateral, else MathOverflow. When the
// selected collateral is a few units, the cap-adjusted debt is 1 unit, the fee rounds up to the
// whole collateral and the liquidation reverts: a dust collateral can never be seized.
// ---------------------------------------------------------------------------------------------
#[test]
fn hunt_bs06_fee_round_up_blocks_dust_collateral_liquidation() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_b, &(1000 * ONE), &s.user, &0u32);
    // dust collateral in A: 1 unit (aToken transfer from a funded account; no min first deposit)
    let donor = Address::generate(&env);
    fund_and_supply(&s, &donor, &s.asset_a, 1 * ONE);
    a_token::Client::new(&env, &s.a_token_a).transfer(&donor, &s.user, &1i128);
    assert!(coll_bit(&s, &s.user, &s.asset_a));
    let (asset_c, _, _) = new_reserve(&s, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &asset_c, 1_000_000 * ONE);
    s.router.borrow(&s.user, &asset_c, &(450 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &asset_c, PRICE_ONE_DOLLAR * 15 / 10);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &asset_c, 1000 * ONE);
    let r = s.router.try_liquidation_call(&liq, &s.asset_a, &asset_c, &s.user, &(10 * ONE), &false);
    std::println!("BS06 dust-collateral liquidation err={}", r.is_err());
    assert!(r.is_err(), "liquidation of the 1-unit collateral reverts");
    // with the fee set to 0 the same liquidation goes through (the revert is the fee rounding)
    s.router.set_flash_loan_premium(&0u128);
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset_c, &s.user, &(10 * ONE), &false).is_ok());
}

// B-S01 (second path): the same gap in execute_liquidation (router.rs:1016-1046).
#[test]
fn hunt_bs01_execute_liquidation_path_leaves_other_debt_unbooked() {
    let env = Env::default();
    let s = Setup::new(&env);
    let (asset_c, _a_c, debt_token_c) = new_reserve(&s, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &asset_c, 1_000_000 * ONE);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(400 * ONE), &1u32, &0u32, &s.user);
    s.router.borrow(&s.user, &asset_c, &(400 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 30 / 100);
    // handler pays 0.3 B per A (the oracle rate)
    let h = make_handler(&s, &[&s.asset_b], 3, 10);
    let liq = Address::generate(&env);
    s.router.prepare_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(400 * ONE), &0u128, &Some(h.clone()));
    s.router.execute_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(env.ledger().timestamp() + 100));
    let d_c = debt_token::Client::new(&env, &debt_token_c);
    assert_eq!(a_token::Client::new(&env, &s.a_token_a).balance(&s.user), 0);
    assert!(s.router.get_reserve_deficit(&s.asset_b) > 0);
    assert!(d_c.balance(&s.user) as u128 >= 400 * ONE);
    assert_eq!(s.router.get_reserve_deficit(&asset_c), 0);
    assert_eq!(s.router.get_user_account_data(&s.user).total_collateral_base, 0);
}

// =============================================================================================
// Claim proofs (each runs the seen-item proof that asserts the bad outcome)
// =============================================================================================
#[test]
fn hunt_b03_max_reserves_check_counts_active_reserve() { hunt_bs04_max_reserves_check_counts_already_active_reserve(); }
#[test]
fn hunt_b04_fee_round_up_blocks_dust_collateral_liquidation() { hunt_bs06_fee_round_up_blocks_dust_collateral_liquidation(); }

// =============================================================================================
// Strengthening round (VALIDITY-GATE v3 rule 2)
// =============================================================================================

/// Deploy a second interest-rate strategy with RAY-scaled parameters (the Setup one is ~1e-8/yr)
/// and point a reserve at it through the configurator entry point.
fn real_rates(s: &Setup, asset: &Address) {
    let irs = s.env.register(interest_rate_strategy::WASM, ());
    let mut a = Vec::new(s.env);
    a.push_back(s.admin.clone().into_val(s.env));
    a.push_back((20_000_000_000_000_000_000_000_000u128).into_val(s.env)); // base 2%
    a.push_back((200_000_000_000_000_000_000_000_000u128).into_val(s.env)); // slope1 20%
    a.push_back((1_000_000_000_000_000_000_000_000_000u128).into_val(s.env)); // slope2 100%
    a.push_back((800_000_000_000_000_000_000_000_000u128).into_val(s.env)); // optimal 80%
    let _: () = s.env.invoke_contract(&irs, &soroban_sdk::Symbol::new(s.env, "initialize"), a);
    s.router.update_reserve_rate_strategy(&s.pool_configurator, asset, &irs);
}

// B-01 ask (opus + fable): measured incremental loss to C suppliers from the stranded debt.
#[test]
fn hunt_b01_bad_debt_cleanup_ignores_other_debt_reserves_s2_phantom_interest() {
    let env = Env::default();
    let s = Setup::new(&env);
    let (asset_c, a_token_c, debt_token_c) = new_reserve(&s, 8000, 8500);
    real_rates(&s, &asset_c);
    fund_and_supply(&s, &s.liquidity_provider, &asset_c, 1_000_000 * ONE);
    // honest demand for C: utilization ~70%
    let bob = Address::generate(&env);
    fund_and_supply(&s, &bob, &s.asset_b, 3_000_000 * ONE);
    s.router.borrow(&bob, &asset_c, &(700_000 * ONE), &1u32, &0u32, &bob);

    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(400 * ONE), &1u32, &0u32, &s.user);
    s.router.borrow(&s.user, &asset_c, &(400 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 30 / 100);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_b, 1000 * ONE);
    s.router.liquidation_call(&liq, &s.asset_a, &s.asset_b, &s.user, &(400 * ONE), &false);

    let d_c = debt_token::Client::new(&env, &debt_token_c);
    let stranded_t0 = d_c.balance(&s.user) as u128;
    assert_eq!(s.router.get_user_account_data(&s.user).total_collateral_base, 0);
    assert_eq!(s.router.get_reserve_deficit(&asset_c), 0);

    env.ledger().with_mut(|l| l.timestamp += 31_536_000);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 30 / 100);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR);
    set_price(&s, &asset_c, PRICE_ONE_DOLLAR);
    s.router.update_reserve_state(&asset_c);
    let stranded_t1 = d_c.balance(&s.user) as u128;
    let rate = s.router.get_reserve_data(&asset_c).current_variable_borrow_rate;
    std::println!("B01-s2 borrow rate(ray)={} stranded C debt t0={} t1={} phantom interest={} C deficit={}",
        rate, stranded_t0, stranded_t1, stranded_t1 - stranded_t0, s.router.get_reserve_deficit(&asset_c));
    // A full cleanup at t0 would book 400 C as deficit and stop. Instead the 400 C keeps accruing
    // interest that the liquidity index credits to C suppliers: C suppliers' unbacked claim after
    // one year = stranded_t1 > 400 C; the excess is pure phantom income never collectable.
    assert!(stranded_t0 >= 400 * ONE);
    assert!(stranded_t1 > stranded_t0 + 40 * ONE, "> 40 C of phantom interest in one year");
    assert_eq!(s.router.get_reserve_deficit(&asset_c), 0, "still nothing booked");
    let _ = a_token_c;
}


// B-04 ask (fable): a non-dust debt (200 D) that no collateral choice can liquidate and that ends
// as unbooked bad debt because of the fee round-up revert.
#[test]
fn hunt_b04_fee_round_up_blocks_dust_collateral_liquidation_s2_unbooked_bad_debt() {
    let env = Env::default();
    let s = Setup::new(&env);
    let (asset_c, _, debt_token_c) = new_reserve(&s, 8000, 8500);
    let (asset_d, _, debt_token_d) = new_reserve(&s, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &asset_c, 1_000_000 * ONE);
    fund_and_supply(&s, &s.liquidity_provider, &asset_d, 1_000_000 * ONE);
    // borrower: 1000 B collateral + a 1-unit A collateral; debts 250 C + 200 D
    s.router.supply(&s.user, &s.asset_b, &(1000 * ONE), &s.user, &0u32);
    let donor = Address::generate(&env);
    fund_and_supply(&s, &donor, &s.asset_a, 1 * ONE);
    a_token::Client::new(&env, &s.a_token_a).transfer(&donor, &s.user, &1i128);
    s.router.borrow(&s.user, &asset_c, &(250 * ONE), &1u32, &0u32, &s.user);
    s.router.borrow(&s.user, &asset_d, &(200 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR * 20 / 100); // B crashes: $200 collateral vs $450 debt
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    // liquidate C against B: B exhausted, C remainder booked (B-01 cleanup for C only)
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &asset_c, 1000 * ONE);
    fund_and_approve(&s, &liq, &asset_d, 1000 * ONE);
    s.router.liquidation_call(&liq, &s.asset_b, &asset_c, &s.user, &(250 * ONE), &false);
    assert_eq!(debt_token::Client::new(&env, &debt_token_c).balance(&s.user), 0);
    assert!(s.router.get_reserve_deficit(&asset_c) > 0);

    // D: 200 D owed; the only collateral left is 1 unit of A
    let d_d = debt_token::Client::new(&env, &debt_token_d);
    assert_eq!(d_d.balance(&s.user) as u128, 200 * ONE);
    // every collateral choice reverts
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset_d, &s.user, &(200 * ONE), &false).is_err());
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset_d, &s.user, &(1 * ONE), &false).is_err());
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset_d, &s.user, &(200 * ONE), &true).is_err());
    assert!(s.router.try_liquidation_call(&liq, &s.asset_b, &asset_d, &s.user, &(200 * ONE), &false).is_err());
    assert_eq!(s.router.get_reserve_deficit(&asset_d), 0, "200 D bad debt unbooked");
    assert_eq!(d_d.balance(&s.user) as u128, 200 * ONE);

    // causation: with the fee at 0 the same call cleans up and books ~200 D as deficit
    s.router.set_flash_loan_premium(&0u128);
    s.router.liquidation_call(&liq, &s.asset_a, &asset_d, &s.user, &(200 * ONE), &false);
    let booked = s.router.get_reserve_deficit(&asset_d);
    std::println!("B04-s2 D deficit booked only after fee=0: {}", booked);
    assert!(booked > 199 * ONE);
    assert_eq!(d_d.balance(&s.user), 0);
}

// B-02 ask (opus): HF drop through the real price-oracle resolution path (custom-oracle feed,
// no manual override). Feed = minimal model of a SEP-40 `lastprice` source (price-oracle
// oracle.rs:287-300 query_custom_oracle calls `lastprice(asset) -> Option<PriceData>`).
#[contract]
pub struct HuntFeed;

#[contractimpl]
impl HuntFeed {
    pub fn set(env: Env, price: u128) {
        env.storage().instance().set(&soroban_sdk::symbol_short!("p"), &price);
    }
    pub fn lastprice(env: Env, _asset: price_oracle::Asset) -> Option<price_oracle::PriceData> {
        let p: u128 = env.storage().instance().get(&soroban_sdk::symbol_short!("p")).unwrap_or(0);
        Some(price_oracle::PriceData { price: p, timestamp: env.ledger().timestamp() })
    }
    pub fn decimals(_env: Env) -> u32 { 14 }
}

#[test]
fn hunt_b02_no_grace_period_after_unpause_s2_feed_price() {
    let env = Env::default();
    let s = Setup::new(&env);
    let feed = env.register(HuntFeed, ());
    let feed_c = HuntFeedClient::new(&env, &feed);
    feed_c.set(&PRICE_ONE_DOLLAR);
    let a_asset = OracleAsset::Stellar(s.asset_a.clone());
    s.oracle.set_custom_oracle(&s.admin, &a_asset, &Some(feed.clone()), &Some(3600u64), &Some(14u32));
    s.oracle.set_manual_override(&s.admin, &a_asset, &None, &None); // A now priced by the feed

    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(800 * ONE), &1u32, &0u32, &s.user);
    assert!(s.router.get_user_account_data(&s.user).health_factor > WAD_);

    s.router.pause(&s.admin);
    feed_c.set(&(PRICE_ONE_DOLLAR * 93 / 100)); // market move reported by the feed
    env.ledger().with_mut(|l| l.timestamp += 600);
    assert_eq!(s.oracle.get_custom_oracle(&a_asset), Some(feed.clone()));
    assert_eq!(s.oracle.get_asset_price(&a_asset), PRICE_ONE_DOLLAR * 93 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);
    assert!(s.router.try_repay(&s.user, &s.asset_b, &(200 * ONE), &1u32, &s.user).is_err());

    s.router.unpause(&s.admin);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_b, 1000 * ONE);
    let a_a = a_token::Client::new(&env, &s.a_token_a);
    let before = a_a.balance(&s.user);
    s.router.liquidation_call(&liq, &s.asset_a, &s.asset_b, &s.user, &(800 * ONE), &false);
    let seized = (before - a_a.balance(&s.user)) as u128;
    std::println!("B02-s2 feed-priced: seized {} A for 800 B", seized);
    assert!(seized * 93 / 100 > 800 * ONE + 35 * ONE);
}
