# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- test function: `test_A02_builderCommissionNotFullyCharged` -> `test_builderCodeSkipsPlpCommissionShare`
- test contract: `A02_BuilderSplit` -> `BuilderCommissionSplit`
- test file: `test/review/A/A02_BuilderSplit.t.sol` -> `test/foundry/BuilderCommissionSplit.t.sol`
- base contract `BaseA` keeps its role (shared deployment); rename to `PanopticV4TestBase` in a submitted copy.

## Files
`test/A02_BuilderSplit.t.sol` (the test), `test/BaseA.sol`, `test/ERC20S.sol`, `test/V4RouterSimple.sol` (the last two
are byte-identical to the contest repo's `test/foundry/testUtils/` files). Other files in `test/` belong to sibling claims.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/A/`. For submission, place the renamed test and
base in `test/foundry/` and point the `ERC20S` / `V4RouterSimple` imports at `./testUtils/`.

## Setup
`forge build`. No fork, no RPC. The builder code constant is a CREATE2 salt mined offline against deployer `address(0)`
(the README factory argument); the test asserts the risk engine returns the expected wallet before using it.

## Command (as replayed)
```
forge test --match-path 'test/review/A/A02_BuilderSplit.t.sol' --match-test 'test_A02_builderCommissionNotFullyCharged' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:17Z)
```
Ran 1 test for test/review/A/A02_BuilderSplit.t.sol:A02_BuilderSplit
[PASS] test_A02_builderCommissionNotFullyCharged() (gas: 1250203)
Logs:
  shares paid, no builder code      10000000000000000000000
  shares burned (to PLPs), no code  10000000000000000000000
  shares paid, builder code         9000000000000000000000
    -> risk engine (protocol)       6500000000000000000000
    -> builder wallet               2500000000000000000000
    -> burned (PLPs)                0
  PLP loss per mint, shares         1000000000000000000000
  PLP loss per mint, token0 wei     1000000000000000

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 5.36ms (2.34ms CPU time)

Ran 1 test suite in 6.13ms (5.36ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```
