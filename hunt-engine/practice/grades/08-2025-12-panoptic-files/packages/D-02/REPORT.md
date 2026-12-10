# `RiskEngine._borrowRate` re-applies rate adaptation on every same-block accrual, so anyone can push borrow rates

**Asset / component:** `RiskEngine.sol` (`_borrowRate`, `updateInterestRate`) and `CollateralTracker.sol` (`_updateInterestRate`, public `accrueInterest`)
**Severity claimed:** Medium. Any account can move a vault's borrow rate with repeated `accrueInterest()` calls and no time passing; the cost is gas and the loss is lender yield, the Code4rena Medium wording for value leaked with a stated attack path.
**Impact category:** Interest-rate manipulation / loss of lender yield

## Summary
The adaptive rate measures elapsed time from the stored epoch, which is `block.timestamp >> 2`, times 4. After an accrual at a timestamp that is not a multiple of 4, the stored "previous time" is 1 to 3 seconds in the past, and every further accrual at the same timestamp adapts `rateAtTarget` by those seconds again and stores the result. The README says the rate "compounds at speed `ADJUSTMENT_SPEED * error` per second"; here it compounds per call.

## Vulnerability details
`contracts/RiskEngine.sol:2203` and `2218-2222`:

```solidity
uint256 previousTime = interestRateAccumulator.marketEpoch() << 2;   // epoch rounded down to 4 s
...
int256 elapsed = Math.min(
    int256(block.timestamp) - int256(previousTime),                 // <- 1-3 s again on every same-block call
    IRM_MAX_ELAPSED_TIME
);
int256 linearAdaptation = speed * elapsed;
```

The epoch stored on each accrual is the rounded one (`contracts/CollateralTracker.sol:999`, `currentEpoch = block.timestamp >> 2;`), while the new rate is written on every call (`contracts/CollateralTracker.sol:1047-1052`):

```solidity
function _updateInterestRate() internal returns (uint128) {
    (uint128 avgRate, uint256 endRateAtTarget) = riskEngine().updateInterestRate(
        _poolUtilizationWad(),
        s_marketState
    );
    s_marketState = s_marketState.updateRateAtTarget(uint40(endRateAtTarget));   // <- stored each call
```

`accrueInterest()` is external with no access control (`contracts/CollateralTracker.sol:879-880`). Interest uses `deltaTime` between epochs, 0 within a block, so the borrow index stays still while the rate moves.

## Impact
Anyone can lower the borrow rate of a vault below target utilization (borrowers pay less, lenders lose that interest) or raise it above target (borrowers are overcharged), and the moved rate stays in force for following accruals. In the test, utilization is 3001 (30.01%), and an account with no position or deposit calls `accrueInterest()` 100,000 times at one timestamp with `ts % 4 == 3`:
- `rateAtTarget` falls from 1,268,342,306 to 976,344,234 and the borrow rate from 745,150,137 to 573,601,492 (per second, WAD); the borrow index does not change;
- over the next 30 days the borrower owes 490,133,841,599,479,440 token0 wei instead of 636,858,289,699,836,270, so lenders lose 146,724,448,100,356,830 wei, 23.04% of the interest (146,724,448,100,356,830 / 636,858,289,699,836,270).

Cost: 43,373 gas per call in the test. The 100,000 calls run in one Foundry transaction, which is above a single block's gas limit; on a live chain they would be split across transactions, and the test does not show that split. A second test shows a single extra call already lowers `rateAtTarget`, and that extra calls change nothing when the timestamp is a multiple of 4.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `PanopticFactoryV4`, `RiskEngine(10_000_000, 10_000_000, address(0), address(0))` per the README, and factory-deployed `PanopticPool`/`CollateralTracker`s. The pool tokens are mock tokens: solmate's `MockERC20` stands in for a standard 18-decimal ERC20, funded with `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Base liquidity goes through Uniswap v4-core's `PoolModifyLiquidityTest`. Interest code is unmodified.

1. The LP deposits 100e18 and alice 1000e18 of each token; alice mints a 330e18 short; two accruals 12 s apart initialise the rate.
2. Warp to a timestamp with `ts % 4 == 3`; one accrual. A snapshot records alice's interest after 30 days (control).
3. An account with no position calls `accrueInterest()` 100,000 times at the same timestamp; then 30 days pass.

```solidity
assertEq(block.timestamp, ts, "no time passed");
assertEq(ct0.borrowIndex(), idx0, "no interest accrued in between");
assertLt(rat1 * 100, rat0 * 80);
assertLt(rate1 * 100, rate0 * 80);
assertLt(owedAttack * 100, controlOwed * 80, "borrower pays >20% less interest; lenders lose it");
assertEq(controlOwed - owedAttack, 146724448100356830, "lenders lose 0.1467 token0 of 0.6369 owed (23.04%)");
```

Command:
```
forge test --match-path 'test/foundry/RateAtTargetSameBlock.t.sol' --match-test 'test_loopedAccrualMovesRateWithNoTimeElapsed|test_oneExtraAccrualAdaptsRateInSameBlock' -vv
```

Output:
```
Ran 2 tests for test/foundry/RateAtTargetSameBlock.t.sol:RateAtTargetSameBlock
[PASS] test_loopedAccrualMovesRateWithNoTimeElapsed() (gas: 4337555399)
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

[PASS] test_oneExtraAccrualAdaptsRateInSameBlock() (gas: 281752)
Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 1.66s (1.66s CPU time)
```

## Recommended fix
Store the adapted rate only on the first accrual of an epoch. `_updateInterestRate` runs before the new epoch is written, so a later call in the same epoch sees the epoch already stored and skips the write; the skipped seconds are still counted later, because `elapsed` is measured from the stored epoch (untested):

```diff
 function _updateInterestRate() internal returns (uint128) {
     (uint128 avgRate, uint256 endRateAtTarget) = riskEngine().updateInterestRate(
         _poolUtilizationWad(),
         s_marketState
     );
-    s_marketState = s_marketState.updateRateAtTarget(uint40(endRateAtTarget));
+    if (s_marketState.marketEpoch() != block.timestamp >> 2)
+        s_marketState = s_marketState.updateRateAtTarget(uint40(endRateAtTarget));
     return avgRate;
 }
```

## References
- `contracts/RiskEngine.sol:2187-2222`
- `contracts/CollateralTracker.sol:879-880`, `999-1003`, `1047-1052`
- Contest README, Interest Rate Model invariants (lines 436-442)
