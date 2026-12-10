# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- `test_C01_lastLongCloserPaysAllLongsShareOfProtocolLoss` -> `test_lastLongCloserPaysAllLongsShareOfProtocolLoss`
- `test_C01_orderDecidesWhoPays` -> `test_closeOrderDecidesWhoPaysCreditShortfall`
- `test_C01_smallLastLongCannotClose` -> `test_smallLastLongCannotCloseAfterProtocolLoss`
- `test_C01_control_noProtocolLoss` -> `test_controlNoProtocolLossBothClosesFree` (not replayed)
- test contract: `C01_CreditLoss` -> `CreditedSharesProtocolLoss`
- test file: `test/review/C/C01_CreditLoss.t.sol` -> `test/foundry/CreditedSharesProtocolLoss.t.sol`
- base contract `BaseC` -> `PanopticV4Base` in a submitted copy.

## Files
`test/C01_CreditLoss.t.sol` (the tests) and `test/BaseC.sol` (real PoolManager, SFPM V4, PanopticFactoryV4, RiskEngine
with the README constructor arguments; solmate `MockERC20` tokens; v4-core `PoolSwapTest`/`PoolModifyLiquidityTest`).
`CS_*.t.sol` belong to other checks and are not needed.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/C/`. For submission, place the renamed test
and base in `test/foundry/`.

## Setup
`forge build`. No fork, no RPC.

## Command (as replayed)
```
forge test --match-path 'test/review/C/C01_CreditLoss.t.sol' --match-test 'test_C01_lastLongCloserPaysAllLongsShareOfProtocolLoss|test_C01_orderDecidesWhoPays|test_C01_smallLastLongCannotClose' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:19Z)
```
Ran 3 tests for test/review/C/C01_CreditLoss.t.sol:C01_CreditLoss
[PASS] test_C01_lastLongCloserPaysAllLongsShareOfProtocolLoss() (gas: 12143126)
Logs:
  ct0 share price before (assets per 1e18 shares): 1000049444603
  ct0 share price after protocol-loss liquidation: 986094681188
  s_creditedShares before closes: 1999971884774143302178685387
  s_creditedShares after eve (first) close: 985870481453280626752864508
  eve   close cost, token0 wei (first closer): 0
  carol close cost, token0 wei (last closer) : 27838361898656950576
  expected haircut from credited-share shortfall (token0 wei): 27838361898656950575
  carol extra cost per 1e18 of her 1e21 long notional: 27838361898656950

[PASS] test_C01_orderDecidesWhoPays() (gas: 11957901)
Logs:
  carol (first) cost: 0
  eve (last) cost: 27838361898656950576

[PASS] test_C01_smallLastLongCannotClose() (gas: 12167975)
Logs:
  frank collateral (token0 wei): 147062559102311124888
  shortfall charged to frank (token0 wei): 274757741388143906256

Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 13.65ms (27.91ms CPU time)

Ran 1 test suite in 14.36ms (13.65ms CPU time): 3 tests passed, 0 failed, 0 skipped (3 total tests)
```
