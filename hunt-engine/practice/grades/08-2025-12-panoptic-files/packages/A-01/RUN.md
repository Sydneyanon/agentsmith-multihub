# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- test function: `test_A01_anyBuilderCodeReverts` -> `test_dispatchRevertsForEveryBuilderCode`
- test contract: `A01_BuilderCode` -> `BuilderCodeDispatch`
- test file: `test/review/A/A01_BuilderCode.t.sol` -> `test/foundry/BuilderCodeDispatch.t.sol`
- base contract: `BaseA` -> `PanopticV4TestBase` (if the base is renamed in the submitted copy; the replayed copy uses `BaseA`)

## Files
`test/` in this package holds the files exactly as replayed: `A01_BuilderCode.t.sol` (the test), `BaseA.sol` (shared
deployment), `ERC20S.sol` and `V4RouterSimple.sol` (byte-identical copies of the contest repo's
`test/foundry/testUtils/ERC20S.sol` and `test/foundry/testUtils/V4RouterSimple.sol`). The other test files in `test/`
belong to sibling claims and are not needed here.

## Where it goes in the contest repo
Replayed from the Foundry project root with the files under `test/review/A/`. For submission, put the renamed test
and `BaseA.sol` (with the `./ERC20S.sol` and `./V4RouterSimple.sol` imports pointed at `./testUtils/`) in `test/foundry/`.

## Setup
`forge build` (dependencies as in the contest README). No fork, no RPC.

## Command (as replayed)
```
forge test --match-path 'test/review/A/A01_BuilderCode.t.sol' --match-test 'test_A01_anyBuilderCodeReverts' -vv
```
Renamed form: `forge test --match-path 'test/foundry/BuilderCodeDispatch.t.sol' --match-test 'test_dispatchRevertsForEveryBuilderCode' -vv`

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:17Z)
```
Ran 1 test for test/review/A/A01_BuilderCode.t.sol:A01_BuilderCode
[PASS] test_A01_anyBuilderCodeReverts() (gas: 1032052)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 8.10ms (1.15ms CPU time)

Ran 1 test suite in 10.83ms (8.10ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```
