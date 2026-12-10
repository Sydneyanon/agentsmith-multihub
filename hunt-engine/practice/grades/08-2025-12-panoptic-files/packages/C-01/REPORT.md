# `CollateralTracker._updateBalancesAndSettle` bills the last long closer for every long's share of protocol loss

**Asset / component:** `CollateralTracker.sol` (`_updateBalancesAndSettle`, credited-shares branch), reached from `PanopticPool.dispatch` when a long is closed
**Severity claimed:** Medium. After a protocol-loss liquidation the last long closer pays tens of tokens that identical earlier closers do not, and a small one cannot close; it needs that liquidation first, which fits the Code4rena Medium wording for value leaked under stated assumptions.
**Impact category:** Loss of user funds / position locked

## Summary
Opening a long adds shares to `s_creditedShares` at the open-time price; closing removes them at the close-time price. After a protocol-loss liquidation lowers the share price, each closer removes more than was added for them, and the branch meant for wei-level Uniswap rounding charges the whole remaining gap to the last closer.

## Vulnerability details
`contracts/CollateralTracker.sol:1427` and `1438-1456`:

```solidity
        : Math.mulDiv(uint256(uint128(longAmount)), _totalSupply, _totalAssets);   // closing: at today's price
...
uint256 _creditedShares = s_creditedShares;
if (_creditedShares < creditDelta) {
    s_creditedShares = 0;
    // add the rounding haircut paid by the option owner at close
    unchecked {
        tokenToPay += int256(uint256(Math.mulDivRoundingUp(
            creditDelta - _creditedShares,          // <- whole shortfall, not rounding, billed to this closer
            _totalAssets, _totalSupply).toUint128()));
    }
} else {
    s_creditedShares -= creditDelta;
}
```

The code comment says the branch covers Uniswap rounding of "~1 asset worth of shares"; the README invariants say: "When a long position is closed, if `creditDelta > s_creditedShares`, the difference must be paid by the option owner as a rounding haircut" and "The rounding haircut from Uniswap position management should not exceed a few wei per position". After a protocol-loss liquidation (which the README treats as a normal outcome) `_totalSupply / _totalAssets` is higher at close than at open, so the gap is a share of the protocol loss, not rounding.

## Impact
In the test, carol and eve hold identical 1e21 token0 longs. A seller with thin collateral is liquidated with protocol loss and the ct0 share price falls from 1,000,049,444,603 to 986,094,681,188 assets per 1e18 shares. Closing in the same block, eve (first) pays 0 and carol (last) pays 27,838,361,898,656,950,576 token0 wei, about 27.8 token0 or 2.78% of her notional (27,838,361,898,656,950 per 1e18). Reversing the order reverses who pays. A small long behind a large one cannot close: frank's 1e21 long has 147,062,559,102,311,124,888 wei of collateral, the gap billed to him is 274,757,741,388,143,906,256 wei, and his close reverts with `NotEnoughTokens`, leaving the position open. The victims only open and close longs; no admin action or special token is involved.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `PanopticFactoryV4`, `RiskEngine(10_000_000, 10_000_000, address(0), address(0))` per the README, and factory-deployed `PanopticPool`/`CollateralTracker`s. The pool tokens are mock tokens: solmate's `MockERC20` stands in for a standard 18-decimal ERC20, funded with `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Swaps go through Uniswap v4-core's `PoolSwapTest` router. The price gap is one large swap (6.5e23 in) taking the pool to tick 9889, followed by 160 oracle pokes 65 seconds apart so the oracle follows before the liquidation.

1. bob sells a 4e21 short at strike 10000; carol and eve each buy a 1e21 long of the same chunk; alice posts 3.5e21 token0 and sells a 1e22 short at strike 100.
2. The price gaps and the oracle catches up; dave liquidates alice through `dispatchFrom`, and the ct0 share price falls.
3. eve closes, then carol closes; each one's change in ct0 asset value is recorded.

```solidity
assertLt(p1, p0, "protocol loss lowered ct0 share price");
assertGt(credited / 2 - creditedMid, 1e25, "first closer removed more credited shares than she added");
assertEq(ce, 0, "first closer pays exactly 0");
assertApproxEqAbs(uint256(cc - ce), expectedHaircut, 1e3, "last closer pays the whole credited-share shortfall");
assertEq(cc - ce, 27838361898656950576, "carol loses 27.838 token0 vs eve (2.78% of her long notional)");
// small last long:
assertEq(bytes4(err), Errors.NotEnoughTokens.selector, "close reverts NotEnoughTokens");
assertEq(stillOpen, 1e21, "frank's long is stuck open");
```

A control in the same file (same price path, no protocol loss) has both closes under 1e15; it was not in this replay.

Command:
```
forge test --match-path 'test/foundry/CreditedSharesProtocolLoss.t.sol' --match-test 'test_lastLongCloserPaysAllLongsShareOfProtocolLoss|test_closeOrderDecidesWhoPaysCreditShortfall|test_smallLastLongCannotCloseAfterProtocolLoss' -vv
```

Output:
```
Ran 3 tests for test/foundry/CreditedSharesProtocolLoss.t.sol:CreditedSharesProtocolLoss
[PASS] test_lastLongCloserPaysAllLongsShareOfProtocolLoss() (gas: 12143126)
Logs:
  ct0 share price before (assets per 1e18 shares): 1000049444603
  ct0 share price after protocol-loss liquidation: 986094681188
  s_creditedShares before closes: 1999971884774143302178685387
  s_creditedShares after eve (first) close: 985870481453280626752864508
  eve   close cost, token0 wei (first closer): 0
  carol close cost, token0 wei (last closer) : 27838361898656950576
  expected haircut from credited-share shortfall (token0 wei): 27838361898656950575
  carol extra cost per 1e18 of her 1e21 long notional: 27838361898656950

[PASS] test_closeOrderDecidesWhoPaysCreditShortfall() (gas: 11957901)
Logs:
  carol (first) cost: 0
  eve (last) cost: 27838361898656950576

[PASS] test_smallLastLongCannotCloseAfterProtocolLoss() (gas: 12167975)
Logs:
  frank collateral (token0 wei): 147062559102311124888
  shortfall charged to frank (token0 wei): 274757741388143906256

Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 13.65ms (27.91ms CPU time)
```

## Recommended fix
Do not bill the closer for the shortfall; the vault already absorbs protocol loss through the share price, and this also absorbs the few wei of Uniswap rounding the branch was written for (untested; a fuller fix tracks credited value per position instead of a shared share count):

```diff
                     if (_creditedShares < creditDelta) {
                         s_creditedShares = 0;
-                        // add the rounding haircut paid by the option owner at close
-                        // rounding up again during conversion potentially add another `1` extra share as ceil*ceil is not idempotent
-                        unchecked {
-                            // can never miscast because  creditDelta > _creditedShares
-                            tokenToPay += int256(
-                                uint256(
-                                    Math
-                                        .mulDivRoundingUp(
-                                            creditDelta - _creditedShares,
-                                            _totalAssets,
-                                            _totalSupply
-                                        )
-                                        .toUint128()
-                                )
-                            );
-                        }
                     } else {
```

## References
- `contracts/CollateralTracker.sol:1416-1466`
- Contest README, invariants for credited shares and share price (lines 377-393)
