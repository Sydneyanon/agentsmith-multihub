// Hunt reviewer A: farm-manager proofs.
#![allow(clippy::unwrap_used)]
extern crate core;

use std::cell::RefCell;

use amm::farm_manager::{FarmAction, FarmParams, PositionAction, RewardsResponse};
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

fn create_farm(suite: &mut TestingSuite, owner: &Addr, lp_denom: &str, start: u64, end: u64) {
    suite.manage_farm(
        owner,
        FarmAction::Fill {
            params: FarmParams {
                lp_denom: lp_denom.to_string(),
                start_epoch: Some(start),
                preliminary_end_epoch: Some(end),
                curve: None,
                farm_asset: Coin {
                    denom: "uusdy".to_string(),
                    amount: Uint128::new(80_000u128),
                },
                farm_identifier: None,
            },
        },
        vec![coin(80_000, "uusdy"), coin(1_000, "uom")],
        |r| {
            r.unwrap();
        },
    );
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

/// A-01: compute_contract_weights drops the contract's earliest recorded weight epoch when
/// start_from_epoch < earliest epoch. A user whose LAST_CLAIMED_EPOCH (global, per user) is older
/// than the first ever position on a new LP gets total_lp_weight = 0 for that epoch and the
/// claim reverts with DivideByZero. Rewards are locked and positions cannot be closed.
#[test]
fn hunt_a01_claim_bricked_when_contract_earliest_weight_dropped() {
    let (mut suite, lp_a, lp_b) = setup();
    let alice = suite.senders[1].clone();
    let farm_owner = suite.senders[0].clone();

    for _ in 0..10 {
        suite.add_one_epoch();
    }
    assert_eq!(current_epoch(&mut suite), 10);

    // Alice stakes LP A and claims once (sets her global LAST_CLAIMED_EPOCH)
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000);
    suite.add_one_epoch().add_one_epoch(); // epoch 12
    suite.claim(&alice, vec![], |r| {
        r.unwrap();
    });

    // epoch 15: farm on LP B starts at epoch 16. Alice is the first ever LP B staker.
    suite.add_one_epoch().add_one_epoch().add_one_epoch(); // epoch 15
    create_farm(&mut suite, &farm_owner, &lp_b, 16, 24);
    open(&mut suite, &alice, "alice_b", &lp_b, 1_000);

    // epoch 18: Alice is the ONLY staker on LP B, she should get the whole emission for 16..18
    suite.add_one_epoch().add_one_epoch().add_one_epoch(); // epoch 18
    assert_eq!(current_epoch(&mut suite), 18);

    suite.query_rewards(&alice, |r| {
        // the query itself fails: Divide by zero
        let err = r.unwrap_err().to_string();
        assert!(err.contains("divide by zero"), "{err}");
    });
    suite.claim(&alice, vec![], |r| {
        let err = r.unwrap_err();
        let s = format!("{:?}", err);
        assert!(s.contains("divide by zero"), "{s}");
    });
    // Alice cannot close her LP B (nor LP A) position either: the pending-rewards check reverts
    suite.manage_position(
        &alice,
        PositionAction::Close {
            identifier: "u-alice_b".to_string(),
            lp_asset: None,
        },
        vec![],
        |r| {
            assert!(r.is_err());
        },
    );
    // Even many epochs later the claim still reverts (start_from_epoch never advances)
    for _ in 0..5 {
        suite.add_one_epoch();
    }
    suite.claim(&alice, vec![], |r| {
        assert!(r.is_err());
    });
    // The only way out is the emergency unlock which burns 10% of the LP as penalty and forfeits rewards
    suite
        .manage_position(
            &alice,
            PositionAction::Withdraw {
                identifier: "u-alice_b".to_string(),
                emergency_unlock: Some(true),
            },
            vec![],
            |r| {
                r.unwrap();
            },
        )
        .query_balance(lp_b.clone(), &alice, |b| {
            // lost 100 LP (10% penalty) of the 1_000 staked
            assert_eq!(b, Uint128::new(1_000_000_000u128 - 100));
        })
        .query_balance("uusdy".to_string(), &alice, |b| {
            // never received any reward although she was the only staker for 8 epochs
            assert_eq!(b, Uint128::new(1_000_000_000u128));
        });
}

/// A-02: total_lp_weight == 0 for an epoch inside a user's claim range is not handled, so
/// a user that exits an LP (while keeping another position open) and later re-enters it
/// while the farm is active cannot claim at all.
#[test]
fn hunt_a02_claim_bricked_after_reentering_empty_lp() {
    let (mut suite, lp_a, lp_b) = setup();
    let alice = suite.senders[1].clone();
    let farm_owner = suite.senders[0].clone();

    for _ in 0..10 {
        suite.add_one_epoch();
    }
    // Farm on LP B from 11 to 30
    create_farm(&mut suite, &farm_owner, &lp_b, 11, 30);
    open(&mut suite, &alice, "alice_a", &lp_a, 1_000);
    open(&mut suite, &alice, "alice_b", &lp_b, 1_000);

    suite.add_one_epoch().add_one_epoch(); // epoch 12
    suite.claim(&alice, vec![], |r| {
        r.unwrap();
    });
    // exit LP B fully at epoch 12 (contract weight for LP B at 13 = 0)
    suite.manage_position(
        &alice,
        PositionAction::Close {
            identifier: "u-alice_b".to_string(),
            lp_asset: None,
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    suite.add_one_epoch().add_one_epoch(); // epoch 14
    open(&mut suite, &alice, "alice_b2", &lp_b, 1_000);
    suite.add_one_epoch().add_one_epoch(); // epoch 16

    suite.claim(&alice, vec![], |r| {
        let s = format!("{:?}", r.unwrap_err());
        assert!(s.contains("divide by zero"), "{s}");
    });
    suite.query_balance("uusdy".to_string(), &alice, |b| {
        // she got rewards only for epochs 11-12; the rest is stuck
        assert!(b < Uint128::new(1_000_000_000u128 + 10_000));
    });
    for _ in 0..20 {
        suite.add_one_epoch();
    }
    suite.claim(&alice, vec![], |r| {
        assert!(r.is_err());
    });
}

/// A-11: validate_farm_epochs (helpers.rs:128-175) accepts a start_epoch in the past. Any
/// account can create a farm on an LP that starts at epoch 1; every staker whose claim range now
/// covers past epochs with zero total LP weight gets a DivideByZero on claim (see A-01/A-02):
/// an attacker can lock other users' rewards and positions on demand.
#[test]
fn hunt_a11_attacker_farm_with_past_start_bricks_claims() {
    let (mut suite, lp_a, lp_b) = setup();
    let bob = suite.senders[1].clone();
    let attacker = suite.senders[2].clone();
    let farm_owner = suite.senders[0].clone();

    for _ in 0..10 {
        suite.add_one_epoch();
    }
    create_farm(&mut suite, &farm_owner, &lp_a, 11, 25);
    open(&mut suite, &bob, "bob_a", &lp_a, 1_000);
    suite.add_one_epoch().add_one_epoch(); // 12
    suite.claim(&bob, vec![], |r| {
        r.unwrap();
    });
    suite.add_one_epoch().add_one_epoch().add_one_epoch(); // 15
    open(&mut suite, &bob, "bob_b", &lp_b, 1_000);
    suite.add_one_epoch().add_one_epoch(); // 17
    // control: a normal farm on LP B (starting next epoch) does not break Bob's claim
    suite.query_rewards(&bob, |r| {
        r.unwrap();
    });
    create_farm(&mut suite, &farm_owner, &lp_b, 18, 25);
    suite.query_rewards(&bob, |r| {
        r.unwrap();
    });
    // attacker creates a cheap farm on LP B that "started" at epoch 1
    suite.manage_farm(
        &attacker,
        FarmAction::Fill {
            params: FarmParams {
                lp_denom: lp_b.clone(),
                start_epoch: Some(1),
                preliminary_end_epoch: Some(30),
                curve: None,
                farm_asset: Coin {
                    denom: "uusdy".to_string(),
                    amount: Uint128::new(29_000u128),
                },
                farm_identifier: None,
            },
        },
        vec![coin(29_000, "uusdy"), coin(1_000, "uom")],
        |r| {
            r.unwrap();
        },
    );
    // Bob is now locked out of claiming (LP A rewards included) and of closing positions
    suite.claim(&bob, vec![], |r| {
        let s = format!("{:?}", r.unwrap_err());
        assert!(s.contains("divide by zero"), "{s}");
    });
    suite.manage_position(
        &bob,
        PositionAction::Close {
            identifier: "u-bob_a".to_string(),
            lp_asset: None,
        },
        vec![],
        |r| {
            assert!(r.is_err());
        },
    );
    for _ in 0..5 {
        suite.add_one_epoch();
    }
    suite.claim(&bob, vec![], |r| {
        assert!(r.is_err());
    });
    // Bob's only exit: emergency unlock, paying the 10% LP penalty and forfeiting LP A rewards
    suite
        .manage_position(
            &bob,
            PositionAction::Withdraw {
                identifier: "u-bob_a".to_string(),
                emergency_unlock: Some(true),
            },
            vec![],
            |r| {
                r.unwrap();
            },
        )
        .query_balance(lp_a.clone(), &bob, |b| {
            assert_eq!(b, Uint128::new(1_000_000_000u128 - 100));
        });
}

/// A-12: the emergency-unlock penalty share for farm owners (position/commands.rs:344-387) is
/// paid to every unique owner of a farm on the LP, including the withdrawing user. A staker can
/// create a minimum farm on their own LP right before an emergency unlock, receive half of their
/// own penalty back, then close the farm and recover the farm asset: the penalty is halved.
#[test]
fn hunt_a12_emergency_penalty_evaded_by_owning_a_farm() {
    let (mut suite, lp_a, _lp_b) = setup();
    let alice = suite.senders[1].clone();
    let bob = suite.senders[2].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    let stake = 100_000_000u128;
    open(&mut suite, &alice, "alice", &lp_a, stake);
    open(&mut suite, &bob, "bob", &lp_a, stake);
    suite.add_one_epoch();

    // Bob: plain emergency unlock, pays 10%
    suite.manage_position(
        &bob,
        PositionAction::Withdraw {
            identifier: "u-bob".to_string(),
            emergency_unlock: Some(true),
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    let bob_lp = RefCell::new(0u128);
    suite.query_balance(lp_a.clone(), &bob, |b| *bob_lp.borrow_mut() = b.u128());

    // Alice: creates a minimum farm on her own LP first (fee 1_000 uom, farm asset refundable)
    suite.manage_farm(
        &alice,
        FarmAction::Fill {
            params: FarmParams {
                lp_denom: lp_a.clone(),
                start_epoch: None,
                preliminary_end_epoch: None,
                curve: None,
                farm_asset: Coin {
                    denom: "uusdy".to_string(),
                    amount: Uint128::new(1_000u128),
                },
                farm_identifier: Some("mine".to_string()),
            },
        },
        vec![coin(1_000, "uusdy"), coin(1_000, "uom")],
        |r| {
            r.unwrap();
        },
    );
    suite.manage_position(
        &alice,
        PositionAction::Withdraw {
            identifier: "u-alice".to_string(),
            emergency_unlock: Some(true),
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    suite.manage_farm(
        &alice,
        FarmAction::Close {
            farm_identifier: "m-mine".to_string(),
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    let alice_lp = RefCell::new(0u128);
    suite.query_balance(lp_a.clone(), &alice, |b| *alice_lp.borrow_mut() = b.u128());
    let start = 1_000_000_000u128;
    let bob_pen = start - *bob_lp.borrow();
    let alice_pen = start - *alice_lp.borrow();
    println!("bob penalty {bob_pen} alice penalty {alice_pen}");
    assert_eq!(bob_pen, stake / 10);
    assert_eq!(alice_pen, stake / 20);
    suite.query_balance("uusdy".to_string(), &alice, |b| {
        assert_eq!(b, Uint128::new(1_000_000_000u128)); // farm asset fully refunded
    });
}

/// A-S18: farm owner can close a farm at any time and take the rewards users already accrued but
/// have not claimed. Test from an UNTRUSTED (non-owner) account: reverts.
#[test]
fn hunt_as18_non_owner_cannot_close_farm() {
    let (mut suite, lp_a, _lp_b) = setup();
    let owner = suite.senders[0].clone();
    let other = suite.senders[2].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    create_farm(&mut suite, &owner, &lp_a, 11, 20);
    suite.manage_farm(
        &other,
        FarmAction::Close {
            farm_identifier: "f-1".to_string(),
        },
        vec![],
        |r| {
            assert!(r.is_err());
        },
    );
}

/// A-13: the emergency unlock penalty is computed with `Decimal::from_ratio(lp_amount, 1)`
/// (position/commands.rs:324). cosmwasm Decimal tops out at ~3.4e20, so any position larger than
/// that (≈340 whole LP tokens of an 18-decimal pool) cannot be emergency-unlocked at all.
#[test]
fn hunt_a13_emergency_unlock_impossible_for_large_positions() {
    let lp_a = lp("a");
    let big = 1_000_000_000_000_000_000_000_000u128; // 1e24
    let mut suite = TestingSuite::default_with_balances(vec![
        coin(1_000_000_000u128, "uom"),
        coin(1_000_000_000u128, "uusdy"),
        coin(big, lp_a.clone()),
    ]);
    suite.instantiate_default();
    let alice = suite.senders[1].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    // 1_000 LP tokens of an 18-dec pool
    open(&mut suite, &alice, "big", &lp_a, 1_000_000_000_000_000_000_000u128);
    open(&mut suite, &alice, "small", &lp_a, 300_000_000_000_000_000_000u128);
    suite.add_one_epoch();
    let reverted = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let failed = RefCell::new(false);
        suite.manage_position(
            &alice,
            PositionAction::Withdraw {
                identifier: "u-big".to_string(),
                emergency_unlock: Some(true),
            },
            vec![],
            |r| *failed.borrow_mut() = r.is_err(),
        );
        let v = *failed.borrow();
        v
    }))
    .unwrap_or(true);
    assert!(reverted, "emergency unlock of a 1e21 LP position should revert");
    // a smaller position (3e20) still works
    suite.manage_position(
        &alice,
        PositionAction::Withdraw {
            identifier: "u-small".to_string(),
            emergency_unlock: Some(true),
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
}

/// A-S19: a farm whose duration exceeds its amount gets emission_rate = 0 (pays nothing) and
/// expand_farm then panics on `% 0` (manager/commands.rs:261). Only the farm owner can expand;
/// from an untrusted account the expand reverts with Unauthorized before the modulo.
#[test]
fn hunt_as19_zero_emission_farm_expand_panics() {
    let (mut suite, lp_a, _lp_b) = setup();
    let owner = suite.senders[1].clone();
    let other = suite.senders[2].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    suite.manage_farm(
        &owner,
        FarmAction::Fill {
            params: FarmParams {
                lp_denom: lp_a.clone(),
                start_epoch: Some(11),
                preliminary_end_epoch: Some(3_000),
                curve: None,
                farm_asset: Coin {
                    denom: "uusdy".to_string(),
                    amount: Uint128::new(1_000u128),
                },
                farm_identifier: Some("z".to_string()),
            },
        },
        vec![coin(1_000, "uusdy"), coin(1_000, "uom")],
        |r| {
            r.unwrap();
        },
    );
    suite.query_farms(None, None, None, |r| {
        assert_eq!(r.unwrap().farms[0].emission_rate, Uint128::zero());
    });
    let expand = |s: &mut TestingSuite, who: &Addr| {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let failed = RefCell::new(false);
            s.manage_farm(
                who,
                FarmAction::Fill {
                    params: FarmParams {
                        lp_denom: lp_a.clone(),
                        start_epoch: None,
                        preliminary_end_epoch: None,
                        curve: None,
                        farm_asset: Coin {
                            denom: "uusdy".to_string(),
                            amount: Uint128::new(1_000u128),
                        },
                        farm_identifier: Some("m-z".to_string()),
                    },
                },
                vec![coin(1_000, "uusdy")],
                |r| *failed.borrow_mut() = r.is_err(),
            );
            let v = *failed.borrow();
            v
        }))
        .unwrap_or(true)
    };
    assert!(expand(&mut suite, &owner));
    assert!(expand(&mut suite, &other));
}

/// A-S20: weights are floored per operation (calculate_weight), so many small expansions add
/// less weight than one full close removes. The contract total drops below the sum of the
/// remaining users' weights (another user's share of an epoch becomes > 100%).
#[test]
fn hunt_as20_weight_rounding_makes_total_smaller_than_user_weight() {
    let (mut suite, lp_a, _lp_b) = setup();
    let alice = suite.senders[1].clone();
    let bob = suite.senders[2].clone();
    let fm = suite.farm_manager_addr.clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    open(&mut suite, &bob, "bob", &lp_a, 100);
    suite.manage_position(
        &alice,
        PositionAction::Create {
            identifier: Some("alice".to_string()),
            unlocking_duration: 86_400 * 30,
            receiver: None,
        },
        vec![coin(1, &lp_a)],
        |r| {
            r.unwrap();
        },
    );
    for _ in 0..49 {
        suite.manage_position(
            &alice,
            PositionAction::Expand {
                identifier: "u-alice".to_string(),
            },
            vec![coin(1, &lp_a)],
            |r| {
                r.unwrap();
            },
        );
    }
    suite.manage_position(
        &alice,
        PositionAction::Close {
            identifier: "u-alice".to_string(),
            lp_asset: None,
        },
        vec![],
        |r| {
            r.unwrap();
        },
    );
    let total = RefCell::new(0u128);
    let bobw = RefCell::new(0u128);
    suite
        .query_lp_weight(&fm, &lp_a, 11, |r| *total.borrow_mut() = r.unwrap().lp_weight.u128())
        .query_lp_weight(&bob, &lp_a, 11, |r| *bobw.borrow_mut() = r.unwrap().lp_weight.u128());
    println!("contract total {} bob {}", total.borrow(), bobw.borrow());
    assert!(*total.borrow() < *bobw.borrow());
}

/// A-S21 (lead attempt): claim loops epochs x farms x LP denoms. cw-multi-test has no gas meter,
/// so this only shows the claim still executes after 400 epochs without claiming.
#[test]
fn hunt_as21_claim_after_many_epochs_attempt() {
    let (mut suite, lp_a, _lp_b) = setup();
    let alice = suite.senders[1].clone();
    let owner = suite.senders[0].clone();
    for _ in 0..10 {
        suite.add_one_epoch();
    }
    open(&mut suite, &alice, "a", &lp_a, 1_000);
    create_farm(&mut suite, &owner, &lp_a, 11, 411);
    for _ in 0..400 {
        suite.add_one_epoch();
    }
    suite.claim(&alice, vec![], |r| {
        r.unwrap();
    });
}
