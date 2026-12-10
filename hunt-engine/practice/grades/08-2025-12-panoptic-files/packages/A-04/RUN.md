# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- test function: `test_A04_anyoneCanReinitAndSweep` -> `test_anyoneCanReinitBuilderWalletAndSweep`
- test contract: `A04_BuilderWalletInit` -> `BuilderWalletTakeover`
- test file: `test/review/A/A04_BuilderWalletInit.t.sol` -> `test/foundry/BuilderWalletTakeover.t.sol`
- base contract `BaseA` -> `PanopticV4TestBase` in a submitted copy.

## Files
`test/A04_BuilderWalletInit.t.sol`, `test/BaseA.sol`, `test/ERC20S.sol`, `test/V4RouterSimple.sol` (the last two are
byte-identical to the contest repo's `test/foundry/testUtils/` files). Other files in `test/` belong to sibling claims.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/A/`. For submission, place the renamed test and
base in `test/foundry/` and point the helper imports at `./testUtils/`.

## Setup
`forge build`. No fork, no RPC.

## Command (as replayed)
```
forge test --match-path 'test/review/A/A04_BuilderWalletInit.t.sol' --match-test 'test_A04_anyoneCanReinitAndSweep' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:18Z)
```
Ran 1 test for test/review/A/A04_BuilderWalletInit.t.sol:A04_BuilderWalletInit
[PASS] test_A04_anyoneCanReinitAndSweep() (gas: 1353771)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 3.46ms (311.96µs CPU time)

Ran 1 test suite in 4.85ms (3.46ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```
