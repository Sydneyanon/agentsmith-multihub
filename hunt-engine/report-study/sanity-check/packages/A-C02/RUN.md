# Run: A-C02 (Sherlock 2025-07-cap)

## Where the files go
Contest repo `sherlock-audit/2025-07-cap` at commit `2bd34fa369d36af8ecc377090d3292ea74ccc669`, folder `cap-contracts/`.

- `test/A_Lender.t.sol` -> `cap-contracts/test/review/A/A_Lender.t.sol`
- `test/StrictMockNetworkMiddleware.sol` -> `cap-contracts/test/review/A/StrictMockNetworkMiddleware.sol` (imported by `A_Lender.t.sol`; not used by this test)

## Setup
```bash
cd cap-contracts
yarn install                               # node_modules mapped in foundry.toml (@openzeppelin, @symbioticfi/*)
git submodule update --init --recursive    # lib/forge-std, lib/layerzero-*
```

## Run command (exactly as in the replay log)
```bash
forge test --offline --match-path 'test/review/A/*.t.sol' -vv
```
Optional narrower run:
```bash
forge test --offline --match-path 'test/review/A/A_Lender.t.sol' --match-test test_A03_restakerInterest_pokingLosesYield -vv
```

## Expected output
The committed replay log (`practice/sealed/06-2025-07-cap/A/replay.txt`) records only the command.
Expected: `test_A03_restakerInterest_pokingLosesYield` reports `[PASS]`, with two console lines:
`restaker interest once / poked every block (100 USDC, 1h): <once> <poked>` and the same for 1000 USDC.
The report's worked example predicts about 571 / 300 and 5719 / 5700 (held-debt arithmetic); the logged values may differ by a unit because the debt balance grows during the hour. Paste the real lines into the report before sending.
