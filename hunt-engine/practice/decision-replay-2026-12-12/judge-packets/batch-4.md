# Known-issue re-decision, batch 4 (4 items)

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

## K2:C-S09
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "oddity": "Destination collateral bit set with no MAX_USER_RESERVES check: 17 active reserves reached",
 "file": "contracts/kinetic-router/src/swap.rs",
 "function": "swap_collateral (320)",
 "test_file": "tests/c4/src/hunt_c.rs",
 "test_name": "hunt_cs09_swap_collateral_bypasses_max_user_reserves",
 "cmd": "cargo test -p k2-c4 hunt_cs09_swap_collateral_bypasses_max_user_reserves",
 "result": "replayed",
 "outcome": "(reviewer decision withheld)"
}
```

## K2:A-04
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "title": "set_user_use_reserve_as_coll bypasses MAX_USER_RESERVES; borrower makes own position too expensive to liquidate",
 "root_cause": "router.rs:1276-1281 sets the collateral bit with no balance requirement and no count_active_reserves() >= MAX_USER_RESERVES check (storage.rs:9), and calculation.rs:127-165 then queries every flagged reserve",
 "attack": "Borrower borrows, then flags 40 zero-balance reserves as collateral; when HF<1, liquidation_call costs grow with the bitmap",
 "impact": "Measured liquidation_call: 2 reserves cpu 25.3M / mem 15.9MB; 20 reserves 64.7M / 43.3MB (> 40 MiB); 42 reserves 120.1M / 78.9MB (> 100M cpu and > 40 MiB) -> unliquidatable position, bad debt",
 "proof_test": "hunt_a04_enable_collateral_bypasses_max_user_reserves",
 "proof_file": "tests/c4/src/hunt_a.rs",
 "proof_cmd": "cargo test -p k2-c4 hunt_a04_enable_collateral_bypasses_max_user_reserves"
}
```

## K2:A-06
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "title": "Self-liquidation with receive_a_token writes off debt while the borrower keeps the collateral",
 "root_cause": "liquidation.rs:485-487 counts aTokens transferred user->user as removed; :562-569 clears the collateral bit and :580-612 books the rest of the debt as deficit",
 "attack": "Borrower with HF<1 and collateral < debt*(1+bonus) calls liquidation_call(self, coll, debt, self, full debt, true)",
 "impact": "Borrower pays 790.48 B for 800 B debt, keeps 997.14 of 1000 aA, deficit 9.52 B; collateral bit cleared although balance remains",
 "loss": "Test asserts: debt 0, paid 7_904_761_906 < 8_000_000_000, aA 9_971_428_572 kept, deficit 95_238_094 > 0",
 "proof_test": "hunt_a06_self_liquidation_receive_atoken",
 "proof_file": "tests/c4/src/hunt_a.rs",
 "proof_cmd": "cargo test -p k2-c4 hunt_a06_self_liquidation_receive_atoken"
}
```

## K2:N-C02
README: `hunt-engine/rust-track/runs/k2/contest-README.md`
```json
{
 "notes_line": "- README known issue says liquidation_call only works up to ~6-7 reserves per user while MAX_USER_RESERVES is 15: 'too many reserves to liquidate' claims are likely judged known."
}
```

