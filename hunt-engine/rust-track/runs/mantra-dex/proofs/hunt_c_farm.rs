// Hunt reviewer C: farm-manager proofs.
#![allow(clippy::unwrap_used, dead_code)]
extern crate core;

use std::cell::RefCell;
use std::collections::HashMap;

use amm::farm_manager::{
    FarmAction, FarmParams, FarmsBy, Position, PositionAction, PositionsBy, RewardsResponse,
};
use cosmwasm_std::{coin, Addr, Coin, Uint128};

use crate::common::suite::TestingSuite;
use crate::common::MOCK_CONTRACT_ADDR_1;

mod common;

fn lp(name: &str) -> String {
    format!("factory/{MOCK_CONTRACT_ADDR_1}/{name}.LP")
}

fn setup() -> (TestingSuite, String, String) {
    let lp_a = lp("a");
    let lp_b = lp("b");
    let mut suite = TestingSuite::default_with_balances(vec![
        coin(1_000_000_000u128, "uom"),
        coin(1_000_000_000u128, "uusdy"),
        coin(1_000_000_000u128, lp_a.clone()),
        coin(1_000_000_000u128, lp_b.clone()),
    ]);
    suite.instantiate_default();
    (suite, lp_a, lp_b)
}

fn current_epoch(suite: &mut TestingSuite) -> u64 {
    let e = RefCell::new(0u64);
    suite.query_current_epoch(|r| *e.borrow_mut() = r.unwrap().epoch.id);
    let v = *e.borrow();
    v
}

fn bal(suite: &mut TestingSuite, who: &Addr, denom: &str) -> u128 {
    let b = RefCell::new(0u128);
    suite.query_balance(denom.to_string(), who, |x| *b.borrow_mut() = x.u128());
    let v = *b.borrow();
    v
}

fn pending(suite: &mut TestingSuite, who: &Addr) -> Result<u128, String> {
    let out = RefCell::new(Ok(0u128));
    suite.query_rewards(who, |r| {
        *out.borrow_mut() = match r {
            Ok(RewardsResponse::RewardsResponse { total_rewards, .. }) => {
                Ok(total_rewards.iter().map(|c| c.amount.u128()).sum())
            }
            Ok(_) => Err("unexpected".to_string()),
            Err(e) => Err(e.to_string()),
        }
    });
    let v = out.borrow().clone();
    v
}

fn fill(
    suite: &mut TestingSuite,
    owner: &Addr,
    lp_denom: &str,
    start: Option<u64>,
    end: Option<u64>,
    amount: u128,
    id: Option<String>,
) -> Result<(), String> {
    let out = RefCell::new(Ok(()));
    suite.manage_farm(
        owner,
        FarmAction::Fill {
            params: FarmParams {
                lp_denom: lp_denom.to_string(),
                start_epoch: start,
                preliminary_end_epoch: end,
                curve: None,
                farm_asset: Coin {
                    denom: "uusdy".to_string(),
                    amount: Uint128::new(amount),
                },
                farm_identifier: id.clone(),
            },
        },
        vec![coin(amount, "uusdy"), coin(1_000, "uom")],
        |r| {
            *out.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{:?}", e));
        },
    );
    let v = out.borrow().clone();
    v
}

fn open(suite: &mut TestingSuite, who: &Addr, id: &str, lp_denom: &str, amount: u128) {
    suite.manage_position(
        who,
        PositionAction::Create {
            identifier: Some(id.to_string()),
            unlocking_duration: 86_400,
            receiver: None,
        },
        vec![coin(amount, lp_denom)],
        |r| {
            r.unwrap();
        },
    );
}

/// C-03 (re-opens A-S18, which was dropped as trusted-role-only although the farm owner is any
/// permissionless farm creator): close_farm (manager/commands.rs:176-196, close_farms :199-224) refunds
/// farm_asset - claimed_amount to the owner at any time, including rewards already accrued to stakers
/// for past epochs but not yet claimed.
#[test]
fn hunt_c03_farm_creator_closes_farm_and_takes_accrued_unclaimed_rewards() {
    let (mut suite, lp_a, _) = setup();
    let creator = suite.senders[2].clone(); // NOT the contract owner (senders[0])
    let alice = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    let usdy0 = bal(&mut suite, &creator, "uusdy");
    fill(&mut suite, &creator, &lp_a, Some(11), Some(19), 80_000, Some("rug".to_string())).unwrap();
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000_000);
    for _ in 0..7 {
        suite.add_one_epoch();
    }
    assert_eq!(current_epoch(&mut suite), 17);
    // Alice (sole staker) has earned 7 epochs x 10_000
    assert_eq!(pending(&mut suite, &alice).unwrap(), 70_000);
    // the creator front-runs her claim and closes the farm
    suite.manage_farm(&creator, FarmAction::Close { farm_identifier: "m-rug".to_string() }, vec![], |r| {
        r.unwrap();
    });
    // creator got the full 80_000 back, including the 70_000 already earned by Alice
    assert_eq!(bal(&mut suite, &creator, "uusdy"), usdy0);
    assert_eq!(pending(&mut suite, &alice).unwrap(), 0);
    let a0 = bal(&mut suite, &alice, "uusdy");
    suite.claim(&alice, vec![], |r| {
        r.unwrap();
    });
    assert_eq!(bal(&mut suite, &alice, "uusdy"), a0);
}

/// C-04: validate_farm_epochs (helpers.rs:128-175) puts no upper bound on preliminary_end_epoch.
/// is_farm_expired (helpers.rs:239-259) computes farm.preliminary_end_epoch + 1 (overflow panic for
/// u64::MAX; overflow-checks = true in the release profile) and create_farm runs it for every existing
/// farm of the LP (manager/commands.rs:65-67, unwrap_or(false) cannot catch a panic). One farm with
/// preliminary_end_epoch = u64::MAX blocks every later farm creation for that LP denom.
#[test]
fn hunt_c04_one_farm_with_max_end_epoch_blocks_all_farm_creation_for_the_lp() {
    let (mut suite, lp_a, lp_b) = setup();
    let attacker = suite.senders[2].clone();
    let honest = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    // attacker: a single farm, minimum amount, end epoch u64::MAX (max_concurrent_farms is 2, one slot stays free)
    fill(&mut suite, &attacker, &lp_a, Some(11), Some(u64::MAX), 1_000, None).unwrap();
    // every later farm creation for lp_a aborts
    let blocked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        fill(&mut suite, &honest, &lp_a, Some(11), Some(19), 80_000, None).is_err()
    }))
    .unwrap_or(true);
    assert!(blocked);
    // months later it is still blocked (the farm can never expire)
    for _ in 0..100 {
        suite.add_one_epoch();
    }
    let e = current_epoch(&mut suite);
    let blocked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        fill(&mut suite, &honest, &lp_a, Some(e + 1), Some(e + 9), 80_000, None).is_err()
    }))
    .unwrap_or(true);
    assert!(blocked);
    // control: other LP denoms are fine
    fill(&mut suite, &honest, &lp_b, Some(e + 1), Some(e + 9), 80_000, None).unwrap();
    // the attacker can take the farm asset back whenever he wants
    let b0 = bal(&mut suite, &attacker, "uusdy");
    suite.manage_farm(&attacker, FarmAction::Close { farm_identifier: "f-1".to_string() }, vec![], |r| {
        r.unwrap();
    });
    assert_eq!(bal(&mut suite, &attacker, "uusdy"), b0 + 1_000);
}

/// C-04b: same root, non-panicking variant: with an end epoch whose start time overflows in the epoch
/// manager (queries.rs:38-47) the Epoch query errors, is_farm_expired errors, create_farm treats the farm
/// as not expired forever (unwrap_or(false)) and expand_farm always fails.
#[test]
fn hunt_cs06_farm_with_unreachable_end_epoch_never_expires() {
    let (mut suite, lp_a, _) = setup();
    let attacker = suite.senders[2].clone();
    let honest = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    fill(&mut suite, &attacker, &lp_a, Some(11), Some(u64::MAX - 1), 1_000, None).unwrap();
    fill(&mut suite, &attacker, &lp_a, Some(11), Some(u64::MAX - 1), 1_000, None).unwrap();
    for _ in 0..100 {
        suite.add_one_epoch();
    }
    let e = current_epoch(&mut suite);
    // both slots are taken for ever by never-expiring farms that emit 0 per epoch
    let r = fill(&mut suite, &honest, &lp_a, Some(e + 1), Some(e + 9), 80_000, None);
    let e = r.unwrap_err(); println!("ERR {}", e.replace('\n', " / ")); assert!(e.contains("exceeds the maximum"));
}

/// C-05 (re-opens A-S19, dropped as trusted-role-only; the farm owner is any user): emission_rate =
/// floor(amount / (end - start)) may be 0 (manager/commands.rs:137-140); the farm then pays nothing to
/// anyone and expand_farm panics on `reward.amount % farm.emission_rate` (manager/commands.rs:258).
#[test]
fn hunt_c05_zero_emission_farm_pays_nothing_and_cannot_be_expanded() {
    let (mut suite, lp_a, _) = setup();
    let creator = suite.senders[2].clone();
    let alice = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    // 80_000 uusdy over 100_000 epochs -> emission 0
    fill(&mut suite, &creator, &lp_a, Some(11), Some(100_011), 80_000, Some("zero".to_string())).unwrap();
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000_000);
    for _ in 0..20 {
        suite.add_one_epoch();
    }
    assert_eq!(pending(&mut suite, &alice).unwrap(), 0);
    let panicked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        fill(&mut suite, &creator, &lp_a, None, None, 80_000, Some("m-zero".to_string())).is_err()
    }))
    .unwrap_or(true);
    assert!(panicked);
}

/// C-06: withdraw_position with emergency_unlock (position/commands.rs:309-420) never checks pending
/// rewards (close_position does, :187) and reconcile_user_state wipes the user's weight history and
/// LAST_CLAIMED_EPOCH: all rewards accrued but not yet claimed are forfeited on top of the penalty and
/// flow back to the farm creator on close.
#[test]
fn hunt_c10_emergency_unlock_forfeits_accrued_rewards() {
    let (mut suite, lp_a, _) = setup();
    let creator = suite.senders[2].clone();
    let alice = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    fill(&mut suite, &creator, &lp_a, Some(11), Some(19), 80_000, Some("f".to_string())).unwrap();
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000_000);
    for _ in 0..7 {
        suite.add_one_epoch();
    }
    assert_eq!(pending(&mut suite, &alice).unwrap(), 70_000);
    let a0 = bal(&mut suite, &alice, "uusdy");
    suite.manage_position(
        &alice,
        PositionAction::Withdraw { identifier: "u-alice_a".to_string(), emergency_unlock: Some(true) },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    assert_eq!(bal(&mut suite, &alice, "uusdy"), a0); // nothing paid out
    assert_eq!(pending(&mut suite, &alice).unwrap(), 0);
    // re-staking does not bring them back
    open(&mut suite, &alice, "alice_a2", &lp_a, 900_000);
    suite.add_one_epoch();
    assert_eq!(pending(&mut suite, &alice).unwrap(), 10_000); // only the new epoch
    let c0 = bal(&mut suite, &creator, "uusdy");
    suite.manage_farm(&creator, FarmAction::Close { farm_identifier: "m-f".to_string() }, vec![], |r| {
        r.unwrap();
    });
    assert_eq!(bal(&mut suite, &creator, "uusdy"), c0 + 80_000);
}

// ---------------------------------------------------------------------------------------------
// C-S08: randomized state-machine exploration with a shadow model (way 2: app time moves).
// Invariants checked: (1) a user never receives more than his fair share upper bound
// sum_e emission(e) * stake_u(e) / total(e); (2) per farm claimed <= emission_rate * elapsed epochs.
// Unexpected error kinds are counted and printed.
// ---------------------------------------------------------------------------------------------
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

fn positions(suite: &mut TestingSuite, who: &Addr) -> Vec<Position> {
    let out = RefCell::new(vec![]);
    suite.query_positions(Some(PositionsBy::Receiver(who.to_string())), None, None, Some(100), |r| {
        *out.borrow_mut() = r.unwrap().positions;
    });
    let v = out.borrow().clone();
    v
}

fn run_fuzz(seed: u64, steps: usize) -> (HashMap<String, u32>, Vec<String>) {
    let (mut suite, lp_a, lp_b) = setup();
    let lps = [lp_a, lp_b];
    let users: Vec<Addr> = vec![suite.senders[1].clone(), suite.senders[2].clone(), suite.senders[3].clone()];
    let farm_owner = suite.senders[0].clone();
    let mut rng = Rng(seed);
    let mut errors: HashMap<String, u32> = HashMap::new();
    let mut violations: Vec<String> = vec![];
    // shadow: stake effective in the current epoch and pending (effective next epoch)
    let mut eff: HashMap<(usize, usize), u128> = HashMap::new();
    let mut pend: HashMap<(usize, usize), u128> = HashMap::new();
    let mut entitlement = [0f64; 3];
    let mut received = [0u128; 3];
    // shadow farms: (lp idx, start, end, rate)
    let mut farms: Vec<(usize, u64, u64, u128)> = vec![];
    for _ in 0..3 {
        suite.add_one_epoch();
    }
    let mut note = |errors: &mut HashMap<String, u32>, tag: &str, e: String| {
        let last = e.lines().last().unwrap_or("").trim().to_string();
        *errors.entry(format!("{tag}: {last}")).or_default() += 1;
    };
    for step in 0..steps {
        let u = rng.below(3) as usize;
        let who = users[u].clone();
        let l = rng.below(2) as usize;
        let lp_denom = lps[l].clone();
        let e = current_epoch(&mut suite);
        match rng.below(100) {
            0..=17 => {
                // open
                let amt = 1 + rng.below(1_000_000) as u128;
                let res = RefCell::new(Ok(()));
                suite.manage_position(
                    &who,
                    PositionAction::Create { identifier: None, unlocking_duration: 86_400, receiver: None },
                    vec![coin(amt, lp_denom.clone())],
                    |r| *res.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{e:?}")),
                );
                match res.into_inner() {
                    Ok(()) => *pend.entry((l, u)).or_default() += amt,
                    Err(e) => note(&mut errors, "open", e),
                }
            }
            18..=27 => {
                // expand
                let ps: Vec<Position> = positions(&mut suite, &who).into_iter().filter(|p| p.open).collect();
                if ps.is_empty() { continue; }
                let p = ps[rng.below(ps.len() as u64) as usize].clone();
                let amt = 1 + rng.below(1_000_000) as u128;
                let li = lps.iter().position(|d| *d == p.lp_asset.denom).unwrap();
                let res = RefCell::new(Ok(()));
                suite.manage_position(
                    &who,
                    PositionAction::Expand { identifier: p.identifier.clone() },
                    vec![coin(amt, p.lp_asset.denom.clone())],
                    |r| *res.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{e:?}")),
                );
                match res.into_inner() {
                    Ok(()) => *pend.entry((li, u)).or_default() += amt,
                    Err(e) => note(&mut errors, "expand", e),
                }
            }
            28..=42 => {
                // close (full or partial)
                let ps: Vec<Position> = positions(&mut suite, &who).into_iter().filter(|p| p.open).collect();
                if ps.is_empty() { continue; }
                let p = ps[rng.below(ps.len() as u64) as usize].clone();
                let li = lps.iter().position(|d| *d == p.lp_asset.denom).unwrap();
                let partial = rng.below(2) == 0 && p.lp_asset.amount.u128() > 1;
                let amt = if partial { 1 + rng.below(p.lp_asset.amount.u128() as u64 - 1) as u128 } else { p.lp_asset.amount.u128() };
                let res = RefCell::new(Ok(()));
                suite.manage_position(
                    &who,
                    PositionAction::Close {
                        identifier: p.identifier.clone(),
                        lp_asset: if partial { Some(coin(amt, p.lp_asset.denom.clone())) } else { None },
                    },
                    vec![],
                    |r| *res.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{e:?}")),
                );
                match res.into_inner() {
                    Ok(()) => *pend.entry((li, u)).or_default() -= amt,
                    Err(e) => note(&mut errors, "close", e),
                }
            }
            43..=50 => {
                // withdraw (maybe emergency)
                let ps = positions(&mut suite, &who);
                if ps.is_empty() { continue; }
                let p = ps[rng.below(ps.len() as u64) as usize].clone();
                let li = lps.iter().position(|d| *d == p.lp_asset.denom).unwrap();
                let emergency = rng.below(3) == 0;
                let res = RefCell::new(Ok(()));
                suite.manage_position(
                    &who,
                    PositionAction::Withdraw { identifier: p.identifier.clone(), emergency_unlock: Some(emergency) },
                    vec![],
                    |r| *res.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{e:?}")),
                );
                match res.into_inner() {
                    Ok(()) => {
                        if p.open {
                            *pend.entry((li, u)).or_default() -= p.lp_asset.amount.u128();
                        }
                    }
                    Err(e) => note(&mut errors, "withdraw", e),
                }
            }
            51..=72 => {
                // claim
                let b0 = bal(&mut suite, &who, "uusdy");
                let q = pending(&mut suite, &who);
                let res = RefCell::new(Ok(()));
                suite.claim(&who, vec![], |r| *res.borrow_mut() = r.map(|_| ()).map_err(|e| format!("{e:?}")));
                match res.into_inner() {
                    Ok(()) => {
                        let got = bal(&mut suite, &who, "uusdy") - b0;
                        received[u] += got;
                        if let Ok(qv) = q {
                            if qv != got {
                                violations.push(format!("seed {seed} step {step}: query {qv} != claimed {got}"));
                            }
                        }
                        if received[u] as f64 > entitlement[u] + 1.0 {
                            violations.push(format!(
                                "seed {seed} step {step} epoch {e}: user {u} received {} > entitlement {}",
                                received[u], entitlement[u]
                            ));
                        }
                    }
                    Err(e) => note(&mut errors, "claim", e),
                }
            }
            73..=80 => {
                // create farm (future start only)
                let start = e + 1 + rng.below(3);
                let end = start + 1 + rng.below(8);
                let amount = 1_000 + rng.below(100_000) as u128;
                match fill(&mut suite, &farm_owner, &lp_denom, Some(start), Some(end), amount, None) {
                    Ok(()) => farms.push((l, start, end, amount / (end - start) as u128)),
                    Err(e) => note(&mut errors, "farm", e),
                }
            }
            _ => {
                // next epoch: pending stakes become effective, entitlement for the new epoch accrues
                suite.add_one_epoch();
                let ne = e + 1;
                for li in 0..2 {
                    for ui in 0..3 {
                        let v = *pend.entry((li, ui)).or_default();
                        eff.insert((li, ui), v);
                    }
                    let total: u128 = (0..3).map(|ui| eff[&(li, ui)]).sum();
                    if total == 0 { continue; }
                    for (fl, s, en, rate) in farms.iter() {
                        if *fl == li && *s <= ne && ne < *en {
                            for ui in 0..3 {
                                entitlement[ui] += *rate as f64 * eff[&(li, ui)] as f64 / total as f64;
                            }
                        }
                    }
                }
            }
        }
        // farm invariant
        let e = current_epoch(&mut suite);
        let fs = RefCell::new(vec![]);
        suite.query_farms(None, None, Some(100), |r| *fs.borrow_mut() = r.unwrap().farms);
        for f in fs.into_inner() {
            let last = e.min(f.preliminary_end_epoch - 1);
            let elapsed = if last >= f.start_epoch { last - f.start_epoch + 1 } else { 0 };
            if f.claimed_amount.u128() > f.emission_rate.u128() * elapsed as u128 {
                violations.push(format!("seed {seed} step {step}: farm {} claimed {} > {} x {}", f.identifier, f.claimed_amount, f.emission_rate, elapsed));
            }
        }
    }
    (errors, violations)
}

#[test]
fn hunt_cs08_fuzz_farm_state_machine() {
    let mut all_errors: HashMap<String, u32> = HashMap::new();
    let mut all_violations = vec![];
    for seed in 1..=40u64 {
        let (errors, violations) = run_fuzz(seed.wrapping_mul(0x9E3779B97F4A7C15), 300);
        for (k, v) in errors {
            *all_errors.entry(k).or_default() += v;
        }
        all_violations.extend(violations);
    }
    let mut ks: Vec<_> = all_errors.into_iter().collect();
    ks.sort();
    for (k, v) in ks {
        println!("ERRKIND {v:5} {k}");
    }
    println!("VIOLATIONS {}", all_violations.len());
    for v in all_violations.iter().take(25) {
        println!("VIOL {v}");
    }
}

/// C-11 (re-tests lead A-S21): compute_contract_weights (farm/commands.rs:309-357) falls back to the
/// EARLIEST contract weight ever recorded for the LP whenever there is no entry exactly at
/// start_from_epoch, and walks one storage read per epoch from there to now, per farm. So even a user who
/// claims every single epoch pays a cost that grows linearly with the age of the LP denom.
/// cw-multi-test does not meter gas, so the proof measures work (wall time) of the same claim at LP age
/// ~100 epochs and ~20_000 epochs.
#[test]
fn hunt_c11_claim_cost_grows_with_lp_age_even_for_users_who_claim_every_epoch() {
    let (mut suite, lp_a, _) = setup();
    let creator = suite.senders[2].clone();
    let alice = suite.senders[1].clone();
    suite.add_one_epoch().add_one_epoch().add_one_epoch();
    // two long farms (max_concurrent_farms = 2), 1_000 per epoch each
    fill(&mut suite, &creator, &lp_a, Some(4), Some(40_004), 40_000_000, None).unwrap();
    fill(&mut suite, &creator, &lp_a, Some(4), Some(40_004), 40_000_000, None).unwrap();
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000_000);

    let mut measure = |suite: &mut TestingSuite, target_epoch: u64| -> (u128, u128) {
        let genesis = 1_712_242_800u64;
        // go to target_epoch - 1 and claim, so that LAST_CLAIMED_EPOCH = target_epoch - 1
        suite.set_time(cosmwasm_std::Timestamp::from_seconds(genesis + (target_epoch - 1) * 86_400));
        suite.claim(&alice, vec![], |r| {
            r.unwrap();
        });
        suite.add_one_epoch();
        assert_eq!(current_epoch(suite), target_epoch);
        let b0 = bal(suite, &alice, "uusdy");
        // median of 5 timings of the Rewards query (same code path as claim), then one real claim
        let mut ts = vec![];
        for _ in 0..5 {
            let t = std::time::Instant::now();
            assert_eq!(pending(suite, &alice).unwrap(), 2_000);
            ts.push(t.elapsed().as_nanos());
        }
        ts.sort();
        suite.claim(&alice, vec![], |r| {
            r.unwrap();
        });
        (ts[2], bal(suite, &alice, "uusdy") - b0)
    };
    let (t_young, got_young) = measure(&mut suite, 100);
    let (t_old, got_old) = measure(&mut suite, 20_000);
    println!("one-epoch claim: LP age 100 epochs {t_young} ns, LP age 20000 epochs {t_old} ns (x{})", t_old / t_young.max(1));
    // the same one-epoch claim of the same reward
    assert_eq!(got_young, 2_000);
    assert_eq!(got_old, 2_000);
    // ... costs at least 20x more work (expected ~200x: one storage read per elapsed epoch per farm)
    assert!(t_old > 20 * t_young);
}
