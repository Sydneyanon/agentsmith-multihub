# How to run the proof (PRACTICE: never sent)

## Files
The test files in `test/` are exactly as replayed. REPORT.md carries a copy with internal names changed (names only;
two comment lines reworded: the header comment no longer says "multicall", since the test makes three separate calls
in one block, and a "step 05b" note was dropped). Renames:

- `test_B01_staleThenUpdateArbitrage` -> `test_tradeAtStoredPythPriceThenPushNewer`
- `test_B01_controlNoPriceMoveNoProfit` -> `test_roundTripWithoutPriceMoveLoses`
- `PythArbB` -> `PythStoredPriceArbTest`
- `BaseB` -> `CovenantPythSetup`
- `PythB` -> `MockPyth`
- `AggB` -> `MockAggregator`
- `TokB` -> `TestToken`
- file `test/review/B/PythArbB.t.sol` -> `test/poc/PythStoredPriceArb.t.sol`
- file `test/review/B/BaseB.sol` -> `test/poc/CovenantPythSetup.sol`

The renamed copy was not re-run (no forge in the writing environment). The rename is mechanical (sed on identifiers),
so it should compile and print the same lines; TSK re-runs it once before any real use.

## Where the test goes
Contest repo code-423n4/2025-10-covenant at scope commit d5ebe44. Put `PythStoredPriceArb.t.sol` and
`CovenantPythSetup.sol` in `test/poc/` (next to the contest's `C4PoC.t.sol`). Imports use `src/...`, `@pyth/...`,
`@openzeppelin/...` and `@euler-price-oracle/...`; `@pyth` resolves as it does for `src/curators/oracles/pyth/PythOracle.sol`.
The replay ran in the engine's testbed with `FOUNDRY_ALLOW_PATHS` set and a `src` remapping added; in the contest repo
itself no extra setup should be needed beyond `forge install` / the repo's own setup (untested there).

## Commands
Replayed (engine testbed, original names):

    forge test --match-path test/review/B/PythArbB.t.sol --match-test test_B01_staleThenUpdateArbitrage -vv

Contest repo (renamed copy, as in REPORT.md):

    forge test --match-path test/poc/PythStoredPriceArb.t.sol --match-test test_tradeAtStoredPythPriceThenPushNewer -vv

## Expected output (replay log, verbatim, from PROOF.md)

    [PASS] test_B01_staleThenUpdateArbitrage() (gas: 1152248)
    Logs:
      eve profit (wei WETH): 33762245147382047
      alice exit without attack: 100000000000000000000
      alice exit with attack: 99966237754852617953
      alice loss (wei WETH): 33762245147382047

    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.67ms (1.13ms CPU time)

The control test `test_B01_controlNoPriceMoveNoProfit` is in the same file; its run is not in PROOF.md.
