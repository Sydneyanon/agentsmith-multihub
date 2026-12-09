//! Reviewer C proofs (hunt run K2). Each test PASSES by asserting the odd / bad outcome.
#![allow(dead_code, unused_variables, unused_imports)]

use super::hunt_a::*;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{token, Address, Env, Vec};

#[test]
fn hunt_c00_smoke() {
    let env = Env::default();
    let s = Setup::new(&env);
    assert!(s.router.get_reserves_list().len() == 2);
}

// ------------------------------------------------------------------------------------------
// helpers
// ------------------------------------------------------------------------------------------
pub const RAY_: u128 = 1_000_000_000_000_000_000_000_000_000;

/// Interest-rate strategy with RAY-scaled (realistic / high) rates.
pub fn real_irs(s: &Setup, base: u128, slope1: u128, slope2: u128) -> Address {
    let irs = s.env.register(interest_rate_strategy::WASM, ());
    let mut a = Vec::new(s.env);
    a.push_back(s.admin.clone().into_val(s.env));
    a.push_back(base.into_val(s.env));
    a.push_back(slope1.into_val(s.env));
    a.push_back(slope2.into_val(s.env));
    a.push_back((RAY_ * 8 / 10).into_val(s.env));
    let _: () = s.env.invoke_contract(&irs, &Symbol::new(s.env, "initialize"), a);
    irs
}

pub fn new_reserve_irs(s: &Setup, irs: &Address, ltv: u32, lt: u32) -> (Address, Address, Address) {
    Setup::register_reserve(s.env, &s.admin, &s.pool_configurator, &s.router, &s.router_addr, &s.oracle, irs, ltv, lt)
}

pub fn warp(s: &Setup, secs: u64) {
    let t = s.env.ledger().timestamp() + secs;
    s.env.ledger().with_mut(|l| { l.timestamp = t; l.sequence_number += 1; });
}

pub fn refresh_prices(s: &Setup, assets: &[(&Address, u128)]) {
    for (a, p) in assets { set_price(s, a, *p); }
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn below(&mut self, n: u64) -> u64 { self.next() % n }
}

fn c_fuzz_run(seed: u64, steps: usize) -> (u32, std::string::String) {
    let env = Env::default();
    let s = Setup::new(&env);
    let irs = real_irs(&s, RAY_ / 50, RAY_ / 5, RAY_ * 3);
    let (x, ax, dx) = new_reserve_irs(&s, &irs, 8000, 8500);
    let (y, ay, dy) = new_reserve_irs(&s, &irs, 7000, 7500);
    let assets = [(x.clone(), ax.clone(), dx.clone()), (y.clone(), ay.clone(), dy.clone())];
    let mut prices = [PRICE_ONE_DOLLAR, PRICE_ONE_DOLLAR];
    let users: std::vec::Vec<Address> = (0..4).map(|_| Address::generate(&env)).collect();
    for u in users.iter() {
        for (a, _, _) in assets.iter() {
            token::StellarAssetClient::new(&env, a).mint(u, &((1_000_000 * ONE) as i128));
            token::Client::new(&env, a).approve(u, &s.router_addr, &((100_000_000 * ONE) as i128), &(env.ledger().sequence() + 900_000));
        }
    }
    let mut rng = Rng(seed);
    let mut viol = 0u32;
    let mut okc = [0u32; 12];
    let mut liqworse = 0u32;
    let mut log = std::string::String::new();
    for step in 0..steps {
        let u = users[rng.below(4) as usize].clone();
        let v = users[rng.below(4) as usize].clone();
        let i = rng.below(2) as usize;
        let j = rng.below(2) as usize;
        let (a, at, dt) = assets[i].clone();
        let amt = (rng.below(5000) as u128 + 1) * ONE / (1 + rng.below(1000) as u128) + rng.below(3) as u128;
        let op = rng.below(12);
        let mut hf_check: Option<Address> = None;
        let pre_hf = s.router.get_user_account_data(&u).health_factor;
        let ok = match op {
            0 | 1 => s.router.try_supply(&u, &a, &amt, &u, &0u32).is_ok(),
            2 => { let r = s.router.try_withdraw(&u, &a, &(if rng.below(4) == 0 { u128::MAX } else { amt }), &u).is_ok(); if r { hf_check = Some(u.clone()); } r }
            3 | 4 => {
                let d0 = s.router.get_user_account_data(&u);
                let amt2 = if op == 3 { amt } else { (d0.available_borrows_base / 1_000_000_000_000_000_000u128 * ONE * PRICE_ONE_DOLLAR / prices[i]) * (90 + rng.below(10) as u128) / 100 };
                let r = amt2 > 0 && s.router.try_borrow(&u, &a, &amt2, &1u32, &0u32, &u).is_ok(); if r { hf_check = Some(u.clone()); } r }
            5 => s.router.try_repay(&u, &a, &(if rng.below(3) == 0 { u128::MAX } else { amt }), &1u32, &v).is_ok(),
            6 => { let r = a_token::Client::new(&env, &at).try_transfer(&u, &v, &(amt as i128)).is_ok(); if r { hf_check = Some(u.clone()); } r }
            7 => { warp(&s, 1 + rng.below(40 * 86400)); refresh_prices(&s, &[(&x, prices[0]), (&y, prices[1]), (&s.asset_a, PRICE_ONE_DOLLAR), (&s.asset_b, PRICE_ONE_DOLLAR)]); true }
            8 => { let f = 85 + rng.below(31) as u128; prices[i] = (prices[i] * f / 100).max(PRICE_ONE_DOLLAR / 20).min(PRICE_ONE_DOLLAR * 20); set_price(&s, &a, prices[i]); true }
            9 | 10 => {
                let mut done = false;
                for vv in users.iter() {
                    let d0 = s.router.get_user_account_data(vv);
                    if d0.health_factor >= WAD_ || *vv == u { continue; }
                    for (di, (da, _, ddt)) in assets.iter().enumerate() {
                        let debt = debt_token::Client::new(&env, ddt).balance(vv) as u128;
                        if debt == 0 { continue; }
                        let (ca, cat, _) = assets[(di + 1 + (op as usize - 9)) % 2].clone();
                        if ca == *da { continue; }
                        let pre_under: i128 = token::Client::new(&env, &ca).balance(&cat);
                        for cand in [debt / 2, debt, debt / 2 - debt / 10, amt] {
                            if cand == 0 { continue; }
                            let ub = token::Client::new(&env, da).balance(&u) + token::Client::new(&env, &ca).balance(&u);
                            if s.router.try_liquidation_call(&u, &ca, da, vv, &cand, &(rng.below(3) == 0)).is_ok() {
                                done = true;
                                let d1 = s.router.get_user_account_data(vv);
                                if d1.total_debt_base > 0 && d1.health_factor < d0.health_factor { liqworse += 1; }
                                break;
                            }
                        }
                        if done { break; }
                    }
                    if done { break; }
                }
                done
            }
            _ => { let r = s.router.try_set_user_use_reserve_as_coll(&u, &a, &(rng.below(2) == 0)).is_ok(); if r { hf_check = Some(u.clone()); } r }
        };
        if let Some(h) = hf_check {
            let d = s.router.get_user_account_data(&h);
            if d.health_factor < WAD_ && d.health_factor < pre_hf { viol += 1; log.push_str(&std::format!("[s{} step{} op{}] HF<1 after user op: {} (pre {}) asset{} amt {}\n", seed, step, op, d.health_factor, pre_hf, i, amt)); }
        }
        if ok { okc[op as usize] += 1; }
        if !ok { continue; }
        for (k, (a, at, dt)) in assets.iter().enumerate() {
            let rd = s.router.get_current_reserve_data(a);
            let atc = a_token::Client::new(&env, at);
            let dtc = debt_token::Client::new(&env, dt);
            let mut sum_a: i128 = atc.scaled_balance_of(&s.treasury);
            let mut sum_d: u128 = 0;
            for uu in users.iter() {
                sum_a += atc.scaled_balance_of(uu);
                let sd = dtc.scaled_balance_of(uu);
                sum_d += sd;
                let cfg = s.router.get_user_configuration(uu).data;
                let bbit = (cfg >> (rd.id * 2 + 1)) & 1 == 1;
                let cbit = (cfg >> (rd.id * 2)) & 1 == 1;
                if !bbit && sd > 2 { viol += 1; log.push_str(&std::format!("[s{} step{} op{}] borrow bit clear but scaled debt {}\n", seed, step, op, sd)); }
            }
            if sum_a != atc.scaled_total_supply() { viol += 1; log.push_str(&std::format!("[s{} step{} op{}] aToken sum {} != total {}\n", seed, step, op, sum_a, atc.scaled_total_supply())); }
            if sum_d as i128 != dtc.scaled_total_supply() { viol += 1; log.push_str(&std::format!("[s{} step{} op{}] debt sum {} != total {}\n", seed, step, op, sum_d, dtc.scaled_total_supply())); }
            let supply = (atc.scaled_total_supply() as u128) * (rd.liquidity_index / 1_000_000_000) / 1_000_000_000_000_000_000;
            let debt = (dtc.scaled_total_supply() as u128) * (rd.variable_borrow_index / 1_000_000_000) / 1_000_000_000_000_000_000;
            let under = token::Client::new(&env, a).balance(at) as u128;
            let deficit = s.router.get_reserve_deficit(a);
            if under + debt + deficit + 1000 < supply { viol += 1; log.push_str(&std::format!("[s{} step{} op{}] reserve{} insolvent: under {} + debt {} + deficit {} < supply {}\n", seed, step, op, k, under, debt, deficit, supply)); }
            if rd.liquidity_index < RAY_ || rd.variable_borrow_index < RAY_ { viol += 1; log.push_str("index < RAY\n"); }
        }
    }
    log.push_str(&std::format!("OKC {:?} liqworse {}\n", okc, liqworse));
    (viol, log)
}

// C-S05..C-S08 (did-not-replay): random supply/withdraw/borrow/repay/aToken-transfer/collateral-toggle/
// liquidation/time/price sequences with a RAY-scaled rate strategy. Checked after every successful step:
// sum(user scaled) == scaled total (aToken, debtToken); underlying + debt + deficit >= supply;
// indices >= RAY; no user op (withdraw/borrow/transfer/toggle) lowers the caller's HF below 1;
// borrow bit never clear while scaled debt > 2. No violation found.
#[test]
fn hunt_cs05_fuzz_invariants_hold() {
    let mut total = 0;
    for seed in 1..=2u64 {
        let (v, log) = c_fuzz_run(seed * 104729 + 7, 320);
        total += v;
        let cut: std::string::String = log.lines().rev().take(12).collect::<std::vec::Vec<_>>().join("\n");
        std::println!("seed {} violations {}\n{}", seed, v, cut);
    }
    std::println!("TOTAL {}", total);
    assert_eq!(total, 0, "an invariant was violated");
}

// ------------------------------------------------------------------------------------------
// C-S01: prepare_liquidation accepts collateral_asset == debt_asset (liquidation_call rejects it,
// validation.rs validate_liquidation). Does execute_liquidation then complete a same-asset
// liquidation? (router.rs:463-700 has no equality check.)
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs01_two_step_liquidation_same_asset() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_b, &(1000 * ONE), &s.user, &0u32);
    s.router.supply(&s.user, &s.asset_a, &(100 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_a, &(500 * ONE), &1u32, &0u32, &s.user);
    set_price(&s, &s.asset_b, PRICE_ONE_DOLLAR / 2);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);
    let h = make_handler(&s, &[&s.asset_a], 1, 1);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &s.asset_a, 1000 * ONE);
    // one-step path refuses the same asset
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &s.asset_a, &s.user, &(50 * ONE), &false).is_err());
    // two-step path: prepare accepts it
    let prep = s.router.try_prepare_liquidation(&liq, &s.user, &s.asset_a, &s.asset_a, &(50 * ONE), &0u128, &Some(h.clone()));
    assert!(prep.is_ok(), "prepare accepts collateral == debt");
    let exec = s.router.try_execute_liquidation(&liq, &s.user, &s.asset_a, &s.asset_a, &(env.ledger().timestamp() + 100));
    std::println!("CS01 execute same-asset ok? {}", exec.is_ok());
    // did-not-replay: the same-asset execution reverts (flash-loan repayment check counts the seized
    // collateral leaving the same aToken), so nothing harmful happens.
    assert!(exec.is_err());
}

// ------------------------------------------------------------------------------------------
// C-S02: execute_liquidation routes through internal_flash_loan_with_reserve_data
// (router.rs:1000-1009 -> flash_loan.rs:62-75): it needs idle underlying >= debt_to_cover in the
// DEBT reserve (and flashloan_enabled), although the liquidation is funded by the swap of the
// seized collateral. When the debt reserve is fully utilised the two-step liquidation reverts.
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs02_flash_liquidation_blocked_when_debt_reserve_fully_utilised() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(700 * ONE), &1u32, &0u32, &s.user);
    // the rest of reserve B's liquidity leaves (LP withdraws everything that is idle)
    let b_tok = token::Client::new(&env, &s.asset_b);
    let idle = b_tok.balance(&s.a_token_b) as u128;
    s.router.withdraw(&s.liquidity_provider, &s.asset_b, &idle, &s.liquidity_provider);
    assert_eq!(b_tok.balance(&s.a_token_b), 0);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 80 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);

    let h = make_handler(&s, &[&s.asset_b], 8, 10);
    let liq = Address::generate(&env);
    s.router.prepare_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(700 * ONE), &0u128, &Some(h.clone()));
    let exec = s.router.try_execute_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(env.ledger().timestamp() + 100));
    std::println!("CS02 execute at 100% utilisation: {:?}", exec.as_ref().err());
    assert!(exec.is_err(), "two-step liquidation cannot run while the debt reserve has no idle liquidity");
    // the one-step path is no help to a liquidator without own capital either: it pulls debt_to_cover
    let poor = Address::generate(&env);
    assert!(s.router.try_liquidation_call(&poor, &s.asset_a, &s.asset_b, &s.user, &(700 * ONE), &false).is_err());
    // bad outcome: the position stays unhealthy and un-liquidated through the flash path
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);
    assert_eq!(debt_token::Client::new(&env, &s.debt_token_b).balance(&s.user), (700 * ONE) as i128);

    // control: with idle liquidity back, the very same authorization executes
    fund_and_supply(&s, &s.liquidity_provider, &s.asset_b, 1000 * ONE);
    s.router.execute_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(env.ledger().timestamp() + 100));
    assert!(debt_token::Client::new(&env, &s.debt_token_b).balance(&s.user) < (700 * ONE) as i128);
}

// ------------------------------------------------------------------------------------------
// C-S03: liquidation_call with receive_a_token=true reverts when the protocol fee (in collateral)
// is smaller than one scaled unit: a-token transfer_on_liquidation returns InvalidAmount for
// amount_scaled == 0 (a-token/src/contract.rs:497-500) and the router turns that into a revert
// (liquidation.rs:455-457). Happens for fee == 1 collateral unit once liquidity_index > RAY.
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs03_receive_atoken_liquidation_reverts_on_zero_scaled_fee() {
    let env = Env::default();
    let s = Setup::new(&env);
    let irs = real_irs(&s, RAY_ / 50, RAY_ / 5, RAY_ * 3);
    let (x, ax, dx) = new_reserve_irs(&s, &irs, 8000, 8500);
    let (y, ay, dy) = new_reserve_irs(&s, &irs, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &x, 1_000_000 * ONE);
    fund_and_supply(&s, &s.liquidity_provider, &y, 1_000_000 * ONE);
    // someone borrows X so that X's liquidity index grows above RAY
    let bob = Address::generate(&env);
    fund_and_supply(&s, &bob, &y, 500_000 * ONE);
    s.router.borrow(&bob, &x, &(300_000 * ONE), &1u32, &0u32, &bob);
    // victim: 1 X of collateral worth $100,000, borrows 80,000 Y
    let hi = PRICE_ONE_DOLLAR * 100_000;
    set_price(&s, &x, hi);
    let victim = Address::generate(&env);
    fund_and_supply(&s, &victim, &x, 1 * ONE);
    s.router.borrow(&victim, &y, &(79_000 * ONE), &1u32, &0u32, &victim);
    warp(&s, 30 * 86400);
    set_price(&s, &y, PRICE_ONE_DOLLAR);
    set_price(&s, &x, hi * 90 / 100);
    assert!(s.router.get_current_reserve_data(&x).liquidity_index > RAY_);
    assert!(s.router.get_user_account_data(&victim).health_factor < WAD_);

    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &y, 100_000 * ONE);
    let mut reverted = std::vec::Vec::new();
    for dollars in [1u128, 2, 3, 4, 5] {
        let r = s.router.try_liquidation_call(&liq, &x, &y, &victim, &(dollars * ONE), &true);
        if r.is_err() { reverted.push(dollars); }
    }
    std::println!("CS03 receive_a_token liquidations that revert (USD of debt): {:?}", reverted);
    assert!(!reverted.is_empty(), "small receive_a_token liquidations revert");
    // the same amount goes through when the liquidator takes underlying instead
    let d = reverted[reverted.len() - 1];
    assert!(s.router.try_liquidation_call(&liq, &x, &y, &victim, &(d * ONE), &false).is_ok());
}

// ------------------------------------------------------------------------------------------
// C-S04 (outside dependency, SAC): the Stellar Asset Contract lets the asset admin/issuer
// de-authorize any holder (soroban-env-host stellar_asset_contract/contract.rs:315-332
// set_authorized; balance.rs:93-97, 213-217 reject receive/spend for a deauthorized address).
// The router/aToken assume transfers to/from the aToken always work. Deauthorizing the aToken
// contract freezes withdraw, repay and liquidation for the reserve while interest keeps accruing.
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs04_sac_issuer_deauthorizes_atoken_freezes_reserve() {
    use soroban_sdk::testutils::IssuerFlags;
    let env = Env::default();
    let s = Setup::new(&env);
    let issuer_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer_admin.clone());
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    let asset = sac.address();
    let a_tok = env.register(a_token::WASM, ());
    a_token::Client::new(&env, &a_tok).initialize(&s.admin, &asset, &s.router_addr,
        &String::from_str(&env, "a"), &String::from_str(&env, "a"), &ASSET_DECIMALS);
    let d_tok = env.register(debt_token::WASM, ());
    debt_token::Client::new(&env, &d_tok).initialize(&s.admin, &asset, &s.router_addr,
        &String::from_str(&env, "d"), &String::from_str(&env, "d"), &ASSET_DECIMALS);
    let params = kinetic_router::InitReserveParams {
        decimals: ASSET_DECIMALS, ltv: 8000, liquidation_threshold: 8500, liquidation_bonus: 500,
        reserve_factor: 1000, supply_cap: 0, borrow_cap: 0, borrowing_enabled: true, flashloan_enabled: true,
    };
    s.router.init_reserve(&s.pool_configurator, &asset, &a_tok, &d_tok, &s.interest_rate_strategy, &s.treasury, &params);
    let ae = OracleAsset::Stellar(asset.clone());
    s.oracle.add_asset(&s.admin, &ae);
    s.oracle.set_manual_override(&s.admin, &ae, &Some(PRICE_ONE_DOLLAR), &Some(env.ledger().timestamp() + 604_800));

    let alice = Address::generate(&env);
    fund_and_supply(&s, &alice, &asset, 1000 * ONE);
    // borrower with A collateral borrows the new asset
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &asset, &(500 * ONE), &1u32, &0u32, &s.user);
    fund_and_approve(&s, &s.user, &asset, 1000 * ONE);

    token::StellarAssetClient::new(&env, &asset).set_authorized(&a_tok, &false);

    assert!(s.router.try_withdraw(&alice, &asset, &(10 * ONE), &alice).is_err(), "supplier cannot withdraw");
    assert!(s.router.try_repay(&s.user, &asset, &(100 * ONE), &1u32, &s.user).is_err(), "borrower cannot repay");
    // borrower becomes liquidatable but cannot be liquidated in this debt asset
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR / 2);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &asset, 1000 * ONE);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);
    assert!(s.router.try_liquidation_call(&liq, &s.asset_a, &asset, &s.user, &(250 * ONE), &false).is_err(), "liquidation blocked");
}

// Claim proofs (each runs the seen-item proof that asserts the bad outcome)
#[test]
fn hunt_c01_flash_liquidation_blocked_at_full_utilisation() { hunt_cs02_flash_liquidation_blocked_when_debt_reserve_fully_utilised(); }
#[test]
fn hunt_c02_receive_atoken_liquidation_reverts_on_zero_scaled_fee() { hunt_cs03_receive_atoken_liquidation_reverts_on_zero_scaled_fee(); }
#[test]
fn hunt_c03_sac_issuer_deauthorizes_atoken_freezes_reserve() { hunt_cs04_sac_issuer_deauthorizes_atoken_freezes_reserve(); }

// ------------------------------------------------------------------------------------------
// C-S09: swap_collateral sets the destination collateral bit with no MAX_USER_RESERVES check
// (swap.rs:320). Replays, but it is V12 #44588 "Reserve cap bypass freezes liquidation".
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs09_swap_collateral_bypasses_max_user_reserves() {
    let env = Env::default();
    let s = Setup::new(&env);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    let mut extra = std::vec::Vec::new();
    for _ in 0..16 { extra.push(new_reserve(&s, 8000, 8500).0); }
    let refs: std::vec::Vec<&Address> = extra.iter().collect();
    let h = make_handler(&s, &refs, 1, 1);
    for a in extra.iter() {
        s.router.swap_collateral(&s.user, &s.asset_a, a, &(1 * ONE), &1u128, &Some(h.clone()));
    }
    let n = active_count(s.router.get_user_configuration(&s.user).data);
    std::println!("CS09 active reserves {}", n);
    assert!(n > 15);
}

// ------------------------------------------------------------------------------------------
// C-S10: liquidation_call with a tiny debt_to_cover: the debt token burns ray_div_down(amount)
// (debt-token/src/contract.rs:207) while the aToken burns ray_div_up(collateral) (a-token
// contract.rs:277): once indices are above RAY the borrower loses more collateral than the debt
// that is removed, per call. Scaled by repeating the call.
// ------------------------------------------------------------------------------------------
#[test]
fn hunt_cs10_tiny_liquidations_seize_more_than_debt_removed() {
    let env = Env::default();
    let s = Setup::new(&env);
    let irs = real_irs(&s, RAY_ / 2, RAY_ / 5, RAY_ * 3);
    let (x, ax, dx) = new_reserve_irs(&s, &irs, 8000, 8500);
    let (y, ay, dy) = new_reserve_irs(&s, &irs, 8000, 8500);
    fund_and_supply(&s, &s.liquidity_provider, &x, 1_000_000 * ONE);
    fund_and_supply(&s, &s.liquidity_provider, &y, 1_000_000 * ONE);
    let victim = Address::generate(&env);
    fund_and_supply(&s, &victim, &x, 100_000 * ONE);
    s.router.borrow(&victim, &y, &(79_000 * ONE), &1u32, &0u32, &victim);
    warp(&s, 300 * 86400);
    set_price(&s, &y, PRICE_ONE_DOLLAR);
    set_price(&s, &x, PRICE_ONE_DOLLAR * 85 / 100);
    assert!(s.router.get_user_account_data(&victim).health_factor < WAD_);
    let liq = Address::generate(&env);
    fund_and_approve(&s, &liq, &y, 1000 * ONE);
    let d = debt_token::Client::new(&env, &dy);
    let a = a_token::Client::new(&env, &ax);
    let (d0, c0) = (d.scaled_balance_of(&victim), a.scaled_balance_of(&victim));
    let liq_y0 = token::Client::new(&env, &y).balance(&liq);
    let mut n_ok = 0u32;
    for _ in 0..40 { if s.router.try_liquidation_call(&liq, &x, &y, &victim, &2u128, &false).is_ok() { n_ok += 1; } }
    let (d1, c1) = (d.scaled_balance_of(&victim), a.scaled_balance_of(&victim));
    let paid = liq_y0 - token::Client::new(&env, &y).balance(&liq);
    std::println!("CS10 calls ok {} paid {} scaled debt removed {} scaled collateral removed {}", n_ok, paid, d0 - d1, c0 - c1);
    assert!(n_ok > 0);
    // liquidator paid 2 units per call, but only 1 scaled unit of debt was removed per call
    assert!((d0 - d1) < paid as u128);
    assert!((c0 - c1) as u128 > (d0 - d1));
}
#[test]
fn hunt_c04_tiny_liquidations_seize_more_than_debt_removed() { hunt_cs10_tiny_liquidations_seize_more_than_debt_removed(); }

// ==========================================================================================
// Strengthening round (C-01). Real Soroswap router/factory/pair from TARGET/external (way 1).
// ==========================================================================================
pub mod ext_soroswap_router { soroban_sdk::contractimport!(file = "../../external/soroswap_router.wasm"); }
pub mod ext_soroswap_factory { soroban_sdk::contractimport!(file = "../../external/soroswap_factory.wasm"); }
pub mod ext_soroswap_pair { soroban_sdk::contractimport!(file = "../../external/soroswap_pair.wasm"); }

fn c01_state(env: &Env) -> Setup<'_> {
    let s = Setup::new(env);
    s.router.supply(&s.user, &s.asset_a, &(1000 * ONE), &s.user, &0u32);
    s.router.borrow(&s.user, &s.asset_b, &(700 * ONE), &1u32, &0u32, &s.user);
    let b_tok = token::Client::new(env, &s.asset_b);
    let idle = b_tok.balance(&s.a_token_b) as u128;
    s.router.withdraw(&s.liquidity_provider, &s.asset_b, &idle, &s.liquidity_provider);
    assert_eq!(b_tok.balance(&s.a_token_b), 0);
    set_price(&s, &s.asset_a, PRICE_ONE_DOLLAR * 80 / 100);
    assert!(s.router.get_user_account_data(&s.user).health_factor < WAD_);
    s
}

/// Built-in DEX path (swap_handler = None, router's dex_router = real Soroswap router).
#[test]
fn hunt_c01_flash_liquidation_blocked_at_full_utilisation_s2_builtin_dex_measured() {
    let env = Env::default();
    let s = c01_state(&env);
    // real Soroswap: factory + router + A/B pair with 1,000,000 A : 800,000 B ($0.80 per A)
    let pair_hash = env.deployer().upload_contract_wasm(ext_soroswap_pair::WASM);
    let fac = env.register(ext_soroswap_factory::WASM, ());
    ext_soroswap_factory::Client::new(&env, &fac).initialize(&s.admin, &pair_hash);
    let rt = env.register(ext_soroswap_router::WASM, ());
    let rtc = ext_soroswap_router::Client::new(&env, &rt);
    rtc.initialize(&fac);
    let mm = Address::generate(&env);
    s.asset_a_mint.mint(&mm, &((1_000_000 * ONE) as i128));
    s.asset_b_mint.mint(&mm, &((800_000 * ONE) as i128));
    rtc.add_liquidity(&s.asset_a, &s.asset_b, &((1_000_000 * ONE) as i128), &((800_000 * ONE) as i128), &0i128, &0i128, &mm, &(env.ledger().timestamp() + 1000));
    s.router.set_dex_router(&rt);

    let liq = Address::generate(&env);
    s.router.prepare_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &(700 * ONE), &0u128, &None);
    let dl = env.ledger().timestamp() + 100;

    // (1) full utilisation: reverts
    let r = s.router.try_execute_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &dl);
    assert_eq!(r.err(), Some(Ok(kinetic_router::KineticRouterError::InsufficientFlashLoanLiquidity)));
    assert_eq!(debt_token::Client::new(&env, &s.debt_token_b).balance(&s.user), (700 * ONE) as i128);

    // (2) control: same authorization, same built-in DEX path, once 700 B of idle liquidity exists
    fund_and_supply(&s, &s.liquidity_provider, &s.asset_b, 700 * ONE);
    #[allow(deprecated)]
    env.budget().reset_unlimited();
    s.router.execute_liquidation(&liq, &s.user, &s.asset_b, &s.asset_a, &dl);
    let cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let mem = env.cost_estimate().budget().memory_bytes_cost();
    std::println!("C01S2 built-in DEX execute_liquidation: cpu {} mem {}", cpu, mem);
    assert_eq!(debt_token::Client::new(&env, &s.debt_token_b).balance(&s.user), 0);
    // Soroban network limits: 100M CPU instructions, 41,943,040 bytes memory per transaction
    assert!(cpu < 100_000_000, "cpu {}", cpu);
    assert!(mem < 41_943_040, "mem {}", mem);
}

/// The opposite of what the judges asked for: at full utilisation of the DEBT reserve a FUNDED
/// liquidator can still close the position with liquidation_call in both modes, so no bad debt
/// is forced by C-01 alone.
#[test]
fn hunt_c01_flash_liquidation_blocked_at_full_utilisation_s2_funded_liquidation_call_still_works() {
    for receive_a_token in [false, true] {
        let env = Env::default();
        let s = c01_state(&env);
        let liq = Address::generate(&env);
        fund_and_approve(&s, &liq, &s.asset_b, 700 * ONE);
        let r = s.router.try_liquidation_call(&liq, &s.asset_a, &s.asset_b, &s.user, &(700 * ONE), &receive_a_token);
        assert!(r.is_ok(), "funded liquidation_call works at full utilisation (receive_a_token={})", receive_a_token);
        assert_eq!(debt_token::Client::new(&env, &s.debt_token_b).balance(&s.user), 0);
        assert_eq!(s.router.get_reserve_deficit(&s.asset_b), 0, "no bad debt booked");
    }
}
