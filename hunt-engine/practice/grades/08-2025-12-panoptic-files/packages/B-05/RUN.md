# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- test function: `test_B05_builder_commission_remainder_kept_by_trader` -> `test_builderCodeTraderKeepsPlpCommissionShare`
- test contract: `CommissionB` -> `BuilderCommissionRemainder`
- test file: `test/review/B/CommissionB.t.sol` -> `test/foundry/BuilderCommissionRemainder.t.sol`
- base contract `BaseB` -> `PanopticV4Base` in a submitted copy.

## Files
`test/CommissionB.t.sol` (the test) and `test/BaseB.sol` (shared deployment: real PoolManager, SFPM V4,
PanopticFactoryV4, RiskEngine with the README constructor arguments; solmate `MockERC20` tokens; v4-core test routers).
Other files in `test/` belong to sibling claims.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/B/`. For submission, place the renamed test and
base in `test/foundry/`.

## Setup
`forge build`. No fork, no RPC. The builder code `0x1000000000dd0bec6` was found off-chain so that the CREATE2 wallet
(factory `address(0)`) fits in 128 bits; the test asserts this before using it.

## Command (as replayed)
```
forge test --match-path 'test/review/B/CommissionB.t.sol' --match-test 'test_B05_builder_commission_remainder_kept_by_trader' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:18Z)
```
Ran 1 test for test/review/B/CommissionB.t.sol:CommissionB
[PASS] test_B05_builder_commission_remainder_kept_by_trader() (gas: 1237246)
Logs:
  shares paid by trader, no code: 1000000000000000000000000
  shares burned (to PLPs), no code: 1000000000000000000000000
  PLP asset gain, no code: 990099990198010097
  shares paid by trader, with code: 900000000000000000000000
    -> riskEngine (protocol): 650000000000000000000000
    -> builder wallet: 250000000000000000000000
  PLP asset gain, with code: 0
  commission shares kept by trader: 100000000000000000000000
  PLP asset loss vs no-code mint (token0 wei): 990099990198010097

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 4.26ms (1.21ms CPU time)

Ran 1 test suite in 4.74ms (4.26ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```
