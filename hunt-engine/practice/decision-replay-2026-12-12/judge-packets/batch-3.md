# Known-issue re-decision, batch 3 (10 items)

Defensive audit research on a finished public contest; read only the files given; do not recall any judged report.

You are a fresh, independent judge. For each item below apply the four-part known-issue test and nothing else.
Read the contest README named for the item (only that file, plus the item's own test file if you need it).
An item is `known` only if ALL FOUR are `yes`, each with its exact quote:
- K1 same vulnerability: a known entry describes the same root cause (same missing check, wrong formula or wrong order), not the same function, area, topic or symptom.
- K2 same component and behaviour: the same contract and function (or named mechanism) AND the same behaviour the item shows.
- K3 full wording read: you read the whole entry, its heading and every sentence attached to it, and none brings the item back (a cutoff date, an "in scope if", an exception, a condition the item does not meet, partial acceptance). Quote the full entry.
- K4 consequence acknowledged: the entry accepts the harm the item proves, not only the mechanism.
Only the README's known-issues section, a list the README links as its known issues, or a prior audit the README cites (finding not marked fixed) count. An automated tool's output is never a known-issue source unless the README itself lists it as known issues. If a source the README points to is not in the files given, answer `unclear` for the parts that need it.
Return JSON: [{"run","id","k1","k2","k3","k4" (each "yes|no|unclear: <quote>"),"decision": "known|not_known|doubt","source","quote_full","why"}].

## 12:N-B-47
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "notes_line": "- sound: known issue \"amend does not increment the max limits per tx counter\" was confirmed in code and left alone as publicly disclosed and out of scope."
}
```

## 12:B-S14
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Eviction of non-competitive orders compares price only; anyone can evict far orders with a min-size order",
 "where": "CLOB._executeBidLimitOrder/_executeAskLimitOrder",
 "test_file": "test/review/P3/ProverP3.t.sol",
 "test_name": "test_P3_BS14_minOrderEvictsLargeFarOrderWhenBookFull",
 "test": "test/review/P3/ProverP3.t.sol::test_P3_BS14_minOrderEvictsLargeFarOrderWhenBookFull",
 "observed": "With the ask side full at maxNumLimitsPerSide (1000 levels: one honest 10-ether order at the worst/highest price plus 999 min-size orders), the attacker posting a single 0.005 ask at a better-than-worst price evicts the 10-ether far order (its amount becomes 0). The evicted maker is credited the full 10 ether base; the attacker's 0.005 is locked in the new resting order; the level count stays at 1000.",
 "outcome": "replayed"
}
```

## 12:N-notes-d.md:13
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "D-D01: expiring-order gas DoS dropped as known (Zellic GTE CLOB 4.1 \"Potential DOS with many small orders\", acknowledged; quote: \"The removal of expired orders is done during matching, and if there ar",
 "where": "notes-d.md:13",
 "test_file": "test/review/P3/ProverP3.t.sol",
 "test_name": "test_P3_DD01_expiredStackGasAndNoPartialProgress",
 "test": "test/review/P3/ProverP3.t.sol::test_P3_DD01_expiredStackGasAndNoPartialProgress",
 "observed": "300 expired asks stacked on one price level must all be removed inside a single matching call with no partial progress. A crossing buy capped at 2,000,000 gas reverts out-of-gas and removes nothing (numOrders stays 300); an uncapped buy removes all 300 at ~40,208 gas each. Matches the acknowledged Zellic CLOB 4.1 'Potential DOS with many small orders'.",
 "outcome": "replayed"
}
```

## 12:K-D02
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Amend bypasses the per-tx limit counter",
 "where": "CLOB.amend",
 "observed": "not re-tested (same root cause as the quoted line)"
}
```

## 12:K-D03
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Deposit credits before transfer (ERC777 hook flash credit)",
 "where": "AccountManager.deposit:167-168",
 "observed": "not re-tested"
}
```

## 12:K-D04
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "FOK quote-denominated fill passes with a lot's worth unfilled (matchedAmount = takerOrder.amount when baseDelta != matchedBase)",
 "where": "CLOB._matchIncomingOrder:827, _processFillBidOrder:440",
 "observed": "static"
}
```

## K2:A-S01
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "oddity": "Exhausting ONE selected (dust) collateral sets collateral_cap_triggered and burns ALL remaining debt as deficit although the borrower keeps other collateral; borrower then withdraws it",
 "file": "contracts/kinetic-router/src/liquidation.rs",
 "function": "internal_liquidation_call (580-612)",
 "test_file": "tests/c4/src/hunt_a.rs",
 "test_name": "hunt_as01_single_collateral_cap_forgives_all_debt",
 "cmd": "cargo test -p k2-c4 hunt_as01_single_collateral_cap_forgives_all_debt",
 "result": "replayed",
 "outcome": "(reviewer decision withheld)"
}
```

## K2:A-S02
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "oddity": "Any third party can re-enable a collateral the recipient switched off by sending 1 unit of aToken",
 "file": "contracts/kinetic-router/src/router.rs",
 "function": "validate_and_finalize_transfer (1875-1886)",
 "test_file": "tests/c4/src/hunt_a.rs",
 "test_name": "hunt_as02_dust_transfer_reenables_disabled_collateral",
 "cmd": "cargo test -p k2-c4 hunt_as02_dust_transfer_reenables_disabled_collateral",
 "result": "replayed",
 "outcome": "(reviewer decision withheld)"
}
```

## K2:A-S12
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "oddity": "withdraw(u128::MAX) pays ray_mul HALF-UP of the scaled balance while the burn is capped at the scaled balance: up to 1 unit overpaid per withdraw",
 "file": "contracts/kinetic-router/src/operations.rs + a-token/src/contract.rs",
 "function": "withdraw (181-190) + burn_scaled cap (280-283)",
 "test_file": "tests/c4/src/hunt_a.rs",
 "test_name": "hunt_as12_withdraw_max_pays_rounded_up_value",
 "cmd": "cargo test -p k2-c4 hunt_as12_withdraw_max_pays_rounded_up_value",
 "result": "replayed",
 "outcome": "(reviewer decision withheld)"
}
```

## K2:B-S05
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "oddity": "Collateral valued with the stored liquidity index while debt uses the current index",
 "file": "contracts/kinetic-router/src/calculation.rs",
 "function": "calculate_user_account_data_unified (241-247)",
 "test_file": "tests/c4/src/hunt_b.rs",
 "test_name": "hunt_bs05_stale_collateral_index_understates_collateral",
 "cmd": "cargo test -p k2-c4 hunt_bs05",
 "result": "replayed",
 "outcome": "(reviewer decision withheld)"
}
```

