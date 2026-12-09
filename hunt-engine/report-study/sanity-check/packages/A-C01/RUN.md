# Run: A-C01 (Sherlock 2025-07-cap)

## Where the files go
Contest repo `sherlock-audit/2025-07-cap` at commit `2bd34fa369d36af8ecc377090d3292ea74ccc669`, project folder `cap-contracts/`.

- `test/A_Lender.t.sol` -> `cap-contracts/test/review/A/A_Lender.t.sol`
- `test/StrictMockNetworkMiddleware.sol` -> `cap-contracts/test/review/A/StrictMockNetworkMiddleware.sol`

The test imports `../../deploy/TestDeployer.sol` and `../../mocks/MockNetworkMiddleware.sol` from the repo's own `cap-contracts/test/`.

## Setup
```bash
cd cap-contracts
# install the JS dependencies that foundry.toml maps (node_modules: @openzeppelin, @symbioticfi/*, eigenlayer)
yarn install            # or npm install, per the repo's lockfile
git submodule update --init --recursive   # lib/forge-std, lib/layerzero-*
```
The replay ran with `--offline`, so dependencies must already be present.

## Run command (exactly as in the replay log)
```bash
forge test --offline --match-path 'test/review/A/*.t.sol' -vv
```
Narrower, same tests (optional):
```bash
forge test --offline --match-path 'test/review/A/A_Lender.t.sol' --match-test 'test_A01_|test_A02_|test_A02b_' -vv
```

## Expected output
The committed replay log (`practice/sealed/06-2025-07-cap/A/replay.txt`) records only the command, not its output.
Expected: these three tests report `[PASS]`:
- `test_A01_pausedReserve_repayReverts`
- `test_A02_fullUtilisation_repayAndLiquidateRevert`
- `test_A02b_realizeInterestThenRepayReverts`

Before sending, run once and paste the real `[PASS]` lines into the report's PoC section.
