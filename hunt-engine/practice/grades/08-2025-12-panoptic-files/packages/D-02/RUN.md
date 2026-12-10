# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- `test_C02_loopAccrueMovesRateWithNoTimeElapsed` -> `test_loopedAccrualMovesRateWithNoTimeElapsed`
- `test_C02_oneExtraCallAddsThreeSeconds` -> `test_oneExtraAccrualAdaptsRateInSameBlock`
- test contract: `C02_RateAtTargetSameEpoch` -> `RateAtTargetSameBlock`
- test file: `test/review/D/C02_RateAtTargetSameEpoch.t.sol` -> `test/foundry/RateAtTargetSameBlock.t.sol`
- base contract `BaseC` -> `PanopticV4Base` in a submitted copy.

Note: the `C02` prefix is the reviewer's own numbering and is unrelated to any C-package.

## Files
`test/C02_RateAtTargetSameEpoch.t.sol` (the tests) and `test/BaseC.sol` (real PoolManager, SFPM V4, PanopticFactoryV4,
RiskEngine with the README constructor arguments; solmate `MockERC20` tokens; v4-core test routers).
`C01_InterestEvasion.t.sol` belongs to package D-01.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/D/`. For submission, place the renamed test and
base in `test/foundry/`.

## Setup
`forge build`. No fork, no RPC. The first test loops 100,000 calls and uses about 4.3e9 gas; Foundry's default test
gas limit allowed it in the replay.

## Command (as replayed)
```
forge test --match-path 'test/review/D/C02_RateAtTargetSameEpoch.t.sol' --match-test 'test_C02_loopAccrueMovesRateWithNoTimeElapsed|test_C02_oneExtraCallAddsThreeSeconds' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:21Z)
```
Ran 2 tests for test/review/D/C02_RateAtTargetSameEpoch.t.sol:C02_RateAtTargetSameEpoch
[PASS] test_C02_loopAccrueMovesRateWithNoTimeElapsed() (gas: 4337555399)
Logs:
  alice interest owed after 30d (control): 636858289699836270
  utilization (10000 = 100%): 3001
  rateAtTarget before (per sec, WAD): 1268342306
  borrow rate before (per sec, WAD): 745150137
  rateAtTarget after 100k calls, same block: 976344234
  borrow rate after: 573601492
  gas per call: 43373
  alice interest owed after 30d (manipulated): 490133841599479440
  lenders' interest lost over 30d (token0 wei): 146724448100356830

[PASS] test_C02_oneExtraCallAddsThreeSeconds() (gas: 281752)
Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 1.66s (1.66s CPU time)

Ran 1 test suite in 1.66s (1.66s CPU time): 2 tests passed, 0 failed, 0 skipped (2 total tests)
```
