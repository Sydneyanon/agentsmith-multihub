# Run: C-01 (Sherlock 2025-07-cap)

## Where the file goes
Contest repo `sherlock-audit/2025-07-cap` at commit `2bd34fa369d36af8ecc377090d3292ea74ccc669`, folder `cap-contracts/`.

- `test/C_Chain.t.sol` -> `cap-contracts/test/review/C/C_Chain.t.sol`

It imports `../../deploy/TestDeployer.sol` and `../../mocks/MockNetworkMiddleware.sol` from the repo's own `cap-contracts/test/`.

## Setup
```bash
cd cap-contracts
yarn install                               # node_modules mapped in foundry.toml
git submodule update --init --recursive    # lib/forge-std, lib/layerzero-*
```

## Run command (exactly as in the replay log)
```bash
forge test --offline --match-path 'test/review/C/*.t.sol' -vv
```
Optional narrower run:
```bash
forge test --offline --match-path 'test/review/C/C_Chain.t.sol' --match-test 'test_C01' -vv
```

## Expected output
The committed replay log (`practice/sealed/06-2025-07-cap/C/replay.txt`) records only the command.
Expected `[PASS]` for `test_C01_liquidationClosesWindowWhileUnhealthy` and `test_C01b_repeatedWindowResets`, with console lines
`value slashed to caller (8dec): <v>`, `health after liquidation: <h>` and `cycles closed while unhealthy: <n>` (n >= 2 asserted).
The other tests in the file (C02, C04) belong to other claims. Paste the real lines into the report before sending.
