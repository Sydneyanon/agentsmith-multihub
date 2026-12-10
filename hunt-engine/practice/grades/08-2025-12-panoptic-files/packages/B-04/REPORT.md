# `PanopticPool._updateSettlementPostBurn` applies the burn formula on a seller's self-settle, halving other sellers' withdrawable premium

**Asset / component:** `PanopticPool.sol` (`dispatch` settle branch, `_settleOptions`, `_updateSettlementPostBurn`, `_getAvailablePremium`)
**Severity claimed:** Medium. One seller's routine premium collection cuts what other sellers in the chunk receive (half, in the test); principal is untouched, which fits the Code4rena Medium wording for leaked value.
**Impact category:** Loss of earned premium (yield) for option sellers

## Summary
When a seller calls `dispatch` with their current position size, the pool settles their short premium and keeps the position open, but `_updateSettlementPostBurn` rewrites the chunk's `s_grossPremiumLast` with the formula meant for a burn, which removes the position's liquidity term `C * R` although the liquidity stays in the chunk. The chunk's recorded owed premium grows, the settled-to-owed ratio falls, and every other seller's available premium falls with it.

## Vulnerability details
A `dispatch` call whose size equals the stored size is a settle, not a burn (`contracts/PanopticPool.sol:646-649`):

```solidity
// if input positionSize matches the size stored, this is a settlePremium. Otherwise, this is a burn.
if (positionSize == positionSizes[i]) {
    finalTick = getCurrentTick();
    _settleOptions(msg.sender, tokenId, positionSize, riskParameters, finalTick);
```

`_settleOptions` passes a non-zero left slot ("keep open"), and for the owner the short-leg branch runs (`contracts/PanopticPool.sol:1187`, `if (commitLongSettledAndKeepOpen.leftSlot() == 0 || msg.sender == owner)`). With the position kept open, `totalLiquidityBefore` equals `totalLiquidity` (`1210-1212`), but the update still subtracts the position's `C * R` (`contracts/PanopticPool.sol:1262-1276`, right slot; left slot identical):

```solidity
s_grossPremiumLast[chunkKey] = totalLiquidity != 0
    ? LeftRightUnsigned.wrap(uint128(uint256(Math.max(
        (int256(grossPremiumLast.rightSlot() * totalLiquidityBefore) -
            int256(_premiumAccumulatorsByLeg[_leg][0] * positionLiquidity)) +   // <- removes R*C although R stays in T
            int256(legPremia.rightSlot()) * 2 ** 64,
        0)) / totalLiquidity))
```

The code comment above it derives `Ln = (LT - CR + P) / (T - R)` for a burn. For a position that stays open, the correct value is `(LT + P) / T`. Because `Ln` ends too low, `accumulated = (C - Ln) * T / 2^64` in `_getAvailablePremium` (`contracts/PanopticPool.sol:2095-2098`) grows, and each seller's payout `premiumOwed * settledTokens / accumulated` (`2105-2106`) shrinks.

## Impact
Whenever one seller self-settles, every other seller in the chunk can withdraw less premium; no price manipulation, admin action or special token is needed. In the test, alice and bob each sell the same 1e22-size short; after swaps, alice's available premium is 7,200,070,496,114,910,610 (token0 + token1). Bob self-settles once, and alice's available premium drops to 3,600,035,248,057,477,129, half of it. When alice then closes, she ends with 3,600,035,248,057,433,481 less than in the same run without bob's call, equal to the drop in her available premium, while her balance before closing is unchanged by bob's call.

This is not the README known issue about inflating gross premium "one token at a time" through rounding in very-low-decimal pools: here the cause is a wrong formula, hit on every self-settle in any pool, with 18-decimal tokens.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `PanopticFactoryV4`, `RiskEngine(10_000_000, 10_000_000, address(0), address(0))` per the README, and factory-deployed `PanopticPool`/`CollateralTracker`s. The two pool tokens are mock tokens: solmate's `MockERC20` stands in for a standard 18-decimal ERC20 and is funded with its `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Swaps and base liquidity go through Uniswap v4-core's own `PoolSwapTest` and `PoolModifyLiquidityTest` routers. Premium logic is unmodified.

1. alice, bob and carol deposit 1e23 of each token; bob and alice each mint the same short (strike 0, width 10) with size 1e22.
2. Six rounds of swaps in both directions of 3e21 generate fees; carol mints 1e18 in the same chunk so the fees are collected into `s_settledTokens`.
3. Snapshot: alice burns; her assets are recorded (control). Revert.
4. bob calls `dispatch` with his unchanged size 1e22 (self-settle); alice burns; her assets are recorded.

```solidity
_settleSelf(bob, tB, 1e22);
(uint256 pb0, uint256 pb1) = _availableShort(alice, tA);
uint256 v1 = ct0.assetsOf(alice) + ct1.assetsOf(alice);
_burn(alice, new TokenId[](0), tA);
uint256 gainAfter = ct0.assetsOf(alice) + ct1.assetsOf(alice);
assertEq(v0, v1, "alice's balance untouched by bob's call");
assertGt(gainControl - gainAfter, 3e18, "alice loses ~half her premium (both tokens)");
uint256 premiumDrop = (pa0 + pa1) - (pb0 + pb1);
assertEq(gainControl - gainAfter, premiumDrop, "alice loses exactly the premium bob's self-settle removed");
assertApproxEqAbs(premiumDrop * 2, pa0 + pa1, 1e6, "= 50% of alice's available premium (to 1e6 wei)");
```

Command:
```
forge test --match-path 'test/foundry/SelfSettlePremium.t.sol' --match-test 'test_selfSettleHalvesOtherSellersAvailablePremium|test_otherSellerReceivesHalfPremiumAfterSelfSettle' -vv
```

Output:
```
Ran 2 tests for test/foundry/SelfSettlePremium.t.sol:SelfSettlePremium
[PASS] test_otherSellerReceivesHalfPremiumAfterSelfSettle() (gas: 4461426)
Logs:
  alice assets after close (control): 199998806233868213719078
  alice assets after close (bob self-settled first): 199995206198620156285597
  alice loss: 3600035248057433481
  alice available premium before bob's self-settle (t0+t1): 7200070496114910610
  alice available premium after  bob's self-settle (t0+t1): 3600035248057477129

[PASS] test_selfSettleHalvesOtherSellersAvailablePremium() (gas: 5552809)
Logs:
  alice available0 before: 3600035248057455305
  bob   available0 before: 3600035248057455305
  alice available0 after bob self-settle: 1800017624028738564
  alice available1 after bob self-settle: 1800017624028738565

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 9.07ms (9.88ms CPU time)
```

## Recommended fix
Only remove the position's `C * R` term when the position is actually burned (untested; the block may need a local copy of the flag for stack depth):

```diff
-                                                        int256(
-                                                            _premiumAccumulatorsByLeg[_leg][0] *
-                                                                positionLiquidity
-                                                        )) +
+                                                        int256(
+                                                            commitLongSettledAndKeepOpen.leftSlot() == 0
+                                                                ? _premiumAccumulatorsByLeg[_leg][0] * positionLiquidity
+                                                                : 0
+                                                        )) +
```
and the same change for `_premiumAccumulatorsByLeg[_leg][1]` in the left slot.

## References
- `contracts/PanopticPool.sol:646-649`, `988-1011`, `1187-1213`, `1237-1300`, `2084-2121`
