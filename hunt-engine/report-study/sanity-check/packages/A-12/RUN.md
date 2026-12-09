# Run: A-12 (Code4rena 2024-11-mantra-dex)

## Where the file goes
Contest repo `code-423n4/2024-11-mantra-dex` at commit `26714ea59dab7ecfafca9db1138d60adcf513588`.

- `test/hunt_a_farm.rs` -> `contracts/farm-manager/tests/hunt_a_farm.rs`

It declares `mod common;` and uses the repo's existing `contracts/farm-manager/tests/common/` suite. No Cargo change needed.
The file holds other claims' tests too (A-01, A-02, A-11, A-13, A-S18 ... A-S21); they can stay.

## Setup
Rust toolchain per the repo; dependencies from crates.io. Nothing else.

## Run command (as recorded in `rust-track/runs/mantra-dex/hunt/replay.json`, key `rerun`)
```bash
cargo test  hunt_ -- --test-threads=1
```
Only this test (the claim's `proof_cmd`):
```bash
cargo test -p farm-manager --test hunt_a_farm hunt_a12
```

## Expected output (from `hunt/replay.log`, lines 185 and 192)
```
test hunt_a12_emergency_penalty_evaded_by_owning_a_farm ... ok
test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.17s
```
The test also prints `bob penalty <n> alice penalty <m>` (captured by cargo unless `-- --nocapture`); the asserted values are 10000000 and 5000000.
