# Run: A-10 (Code4rena 2024-11-mantra-dex)

## Where the files go
Contest repo `code-423n4/2024-11-mantra-dex` at commit `26714ea59dab7ecfafca9db1138d60adcf513588`.

- `test/hunt_a.rs` -> `contracts/pool-manager/src/tests/hunt_a.rs`
- `test/tests-mod.rs.diff`: in `contracts/pool-manager/src/tests/mod.rs` add `pub mod hunt_a;` after line 2
  (the diff also adds `hunt_b` and `hunt_c`, which belong to other claims; add only `hunt_a`).
- `test/pool-manager-Cargo.toml.diff`: in `contracts/pool-manager/Cargo.toml` add `osmosis-std.workspace = true` after line 50
  (end of `[dev-dependencies]`; the workspace `Cargo.toml` already pins `osmosis-std = { version = "0.26.0" }`).

`hunt_a.rs` also contains other claims' tests (A-03 ... A-S23); they compile with it and can be left in.

## Setup
Rust toolchain per the repo (`rust-toolchain` / workspace `Cargo.toml`); no other setup. Dependencies come from crates.io.

## Run command (as recorded in `rust-track/runs/mantra-dex/hunt/replay.json`, key `rerun`)
```bash
cargo test  hunt_ -- --test-threads=1
```
Only this test (the claim's `proof_cmd`):
```bash
cargo test -p pool-manager hunt_a10
```

## Expected output (from `hunt/replay.log`, lines 254 and 270)
```
test tests::hunt_a::hunt_a10_pool_creation_tf_fee_paid_from_lp_funds ... ok
test result: ok. 22 passed; 0 failed; 0 ignored; 0 measured; 49 filtered out; finished in 1.26s
```
(The 22 count includes hunt_b/hunt_c tests from the full replay; with only `hunt_a` added the count differs. `replay-A.log` shows `14 passed` for hunt_a alone.)
