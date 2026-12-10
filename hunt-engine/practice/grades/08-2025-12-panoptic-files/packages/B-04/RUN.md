# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- `test_B04_selfSettle_deflates_other_sellers_premium` -> `test_selfSettleHalvesOtherSellersAvailablePremium`
- `test_B04_realized_loss_on_close` -> `test_otherSellerReceivesHalfPremiumAfterSelfSettle`
- `test_B04_control` -> `test_controlAvailablePremiumWithoutSelfSettle` (not replayed)
- test contract: `PremiumB` -> `SelfSettlePremium`
- test file: `test/review/B/PremiumB.t.sol` -> `test/foundry/SelfSettlePremium.t.sol`
- base contract `BaseB` -> `PanopticV4Base` in a submitted copy.

## Files
`test/PremiumB.t.sol` (the tests) and `test/BaseB.sol` (shared deployment: real PoolManager, SFPM V4, PanopticFactoryV4,
RiskEngine with the README constructor arguments; solmate `MockERC20` tokens; v4-core `PoolSwapTest` and
`PoolModifyLiquidityTest` routers). Other files in `test/` belong to sibling claims.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/B/`. For submission, place the renamed test and
base in `test/foundry/`.

## Setup
`forge build`. No fork, no RPC.

## Command (as replayed)
```
forge test --match-path 'test/review/B/PremiumB.t.sol' --match-test 'test_B04_selfSettle_deflates_other_sellers_premium|test_B04_realized_loss_on_close' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:18Z)
```
Ran 2 tests for test/review/B/PremiumB.t.sol:PremiumB
[PASS] test_B04_realized_loss_on_close() (gas: 4461426)
Logs:
  alice assets after close (control): 199998806233868213719078
  alice assets after close (bob self-settled first): 199995206198620156285597
  alice loss: 3600035248057433481
  alice available premium before bob's self-settle (t0+t1): 7200070496114910610
  alice available premium after  bob's self-settle (t0+t1): 3600035248057477129

[PASS] test_B04_selfSettle_deflates_other_sellers_premium() (gas: 5552809)
Logs:
  alice available0 before: 3600035248057455305
  bob   available0 before: 3600035248057455305
  alice available0 after bob self-settle: 1800017624028738564
  alice available1 after bob self-settle: 1800017624028738565

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 9.07ms (9.88ms CPU time)

Ran 1 test suite in 9.65ms (9.07ms CPU time): 2 tests passed, 0 failed, 0 skipped (2 total tests)
```
