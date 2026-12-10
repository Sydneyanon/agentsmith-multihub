# `CollateralTracker` accrues interest on gross shorts but charges net borrows, so LP shares lose backing

**Asset / component:** `CollateralTracker.sol` (`_calculateCurrentInterestState`, `_updateBalancesAndSettle`, `totalAssets`, `maxWithdraw`)
**Severity claimed:** Medium. No attacker profits, but ordinary use (an account holding a long leg) leaves interest in `totalAssets()` that no borrower owes, so share prices are backed by assets that do not exist and the last withdrawer cannot take out what the shares are priced at. This fits the Code4rena Medium wording for value that leaks under stated conditions.
**Impact category:** Accounting error / LP shortfall

## Summary
Global interest is added to `unrealizedInterest` on `s_assetsInAMM`, which only grows by short notional. Each account is charged on its own `netBorrows = shorts - longs`. When any account holds long legs, the pool books more interest than it can ever collect; the difference stays in `totalAssets()` after every position is closed and every account has settled.

## Vulnerability details
Global accrual uses all shorts (`contracts/CollateralTracker.sol:1006-1016`):

```solidity
_unrealizedGlobalInterest = accumulator.unrealizedInterest();
if (deltaTime > 0) {
    uint128 rawInterest = (Math.wTaylorCompounded(interestRateSnapshot, uint128(deltaTime)))
        .toUint128();
    uint128 interestOwed = Math.mulDivWadRoundingUp(_assetsInAMM, rawInterest).toUint128(); // <- gross shorts
    _unrealizedGlobalInterest += interestOwed;
```

`s_assetsInAMM` moves by `shortAmount` only, while the per-user debt that is later charged is shorts minus longs (`contracts/CollateralTracker.sol:1412` and `1505-1514`):

```solidity
netBorrows = isCreation ? shortAmount - longAmount : longAmount - shortAmount;   // <- net of longs
...
newAssetsInAmm += isCreation ? int256(shortAmount) : -int256(shortAmount);
s_assetsInAMM = uint256(newAssetsInAmm).toUint128();
...
s_interestState[_optionOwner] = s_interestState[_optionOwner].addToLeftSlot(netBorrows);
```

`unrealizedInterest` is only reduced when a user pays (`contracts/CollateralTracker.sol:951-959`), and it is counted in the share price (`contracts/CollateralTracker.sol:503-505`):

```solidity
return uint256(s_depositedAssets) + s_assetsInAMM + s_marketState.unrealizedInterest();
```

`maxWithdraw` caps every exit at `s_depositedAssets - 1` (`contracts/CollateralTracker.sol:651-656`), so the interest that nobody owes can be priced into shares but never paid out.

## Impact
LPs of the tracker hold shares priced above the assets that back them, and the shortfall lands on whoever withdraws last. In the test, bob sells 10 ether and alice sells 10 ether and buys back 5 ether of bob's chunk, so `s_assetsInAMM` is 20,000,000,000,000,000,000 while alice's `netBorrows` is 5,000,000,000,000,000,001 and bob's is 10,000,000,000,000,000,000. After 30 days, with every leg closed and both traders settled:
- 4,017,841,740,941,514 wei of interest is still in `unrealizedInterest`, and `totalAssets()` equals deposited + in-AMM + that amount;
- the three accounts' share claims total 1,200,003,930,330,425,826,030 wei against 1,199,999,999,999,999,999,998 wei of deposited assets: 3,930,330,425,826,032 wei of claims have no backing;
- after alice and bob redeem, the LP's shares are priced at 1,000,034,169,429,733,441,364 wei but `maxWithdraw` allows 1,000,030,239,099,307,615,330 wei: 3,930,330,425,826,034 wei less, equal to the unbacked claims within 2 wei.

The gap grows with long notional, borrow rate and time. No admin action or attacker is needed; holding a long leg next to a short in the same tracker is normal use of `dispatch`.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `RiskEngine` (README constructor arguments) and factory-deployed `PanopticPool`/`CollateralTracker`s. The pool tokens are mock tokens: `ERC20S`, the contest repository's own test ERC20 (`test/foundry/testUtils/ERC20S.sol`), stands in for a standard ERC20 and is funded with its public `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Liquidity goes through the repository's `V4RouterSimple` helper. Interest code runs unmodified.

1. `lp` deposits 1,000 ether, `alice` and `bob` 100 ether of each token.
2. bob mints a 10 ether short at strike 200; alice mints a 10 ether short at strike 100 and a 5 ether long at strike 200.
3. 30 times: warp 1 day and call `accrueInterest()`.
4. Everything is burned; alice and bob call `accrueInterest()`; alice and bob redeem their maximum.

```solidity
assertGt(r, 1e14, "uncollectable interest stays in totalAssets");
assertGt(claims, deposited, "share claims exceed the assets that exist");
assertEq(ct0.totalAssets(), deposited + inAMMNow + r, "totalAssets carries the uncollectable interest r");
...
assertLt(lpMax, lpValue, "last withdrawer is short");
assertApproxEqAbs(lpValue - lpMax, unbacked, 2, "LP loss == claims - deposited");
```

The same file holds a control without alice's long leg, where the leftover interest is below `1e6`; it was not part of this replay.

Command:
```
forge test --match-path 'test/foundry/LongLegPhantomInterest.t.sol' --match-test 'test_longLegsLeaveUnbackedInterestInTotalAssets' -vv
```

Output:
```
Ran 1 test for test/foundry/LongLegPhantomInterest.t.sol:LongLegPhantomInterest
[PASS] test_longLegsLeaveUnbackedInterestInTotalAssets() (gas: 4458187)
Logs:
  netBorrows alice 5000000000000000001
  netBorrows bob   10000000000000000000
  s_assetsInAMM    20000000000000000000
  unrealized interest left (alice long 5e18) 4017841740941514
  tracked deposited assets  1199999999999999999998
  sum of share claims       1200003930330425826030
  totalAssets()             1200004017841740941514
  unbacked share claims (token0 wei) 3930330425826032
  last withdrawer share value 1000034169429733441364
  last withdrawer max out     1000030239099307615330
  last withdrawer loss (token0 wei) 3930330425826034
  loss per 1e18 of LP deposit (1000e18)  3930330425826

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.99ms (3.52ms CPU time)
```

## Recommended fix
Accrue global interest on the sum of positive net borrows, not on `s_assetsInAMM`. Keep a running total next to `s_assetsInAMM` (untested sketch):

```diff
+    uint128 internal s_totalNetBorrows; // sum over users of max(netBorrows, 0)
@@ _updateBalancesAndSettle
-            s_interestState[_optionOwner] = s_interestState[_optionOwner].addToLeftSlot(netBorrows);
+            int128 oldNb = s_interestState[_optionOwner].leftSlot();
+            s_interestState[_optionOwner] = s_interestState[_optionOwner].addToLeftSlot(netBorrows);
+            int128 newNb = s_interestState[_optionOwner].leftSlot();
+            s_totalNetBorrows = uint128(int128(s_totalNetBorrows) + (newNb > 0 ? newNb : int128(0)) - (oldNb > 0 ? oldNb : int128(0)));
@@ _calculateCurrentInterestState
-            uint128 interestOwed = Math.mulDivWadRoundingUp(_assetsInAMM, rawInterest).toUint128();
+            uint128 interestOwed = Math.mulDivWadRoundingUp(s_totalNetBorrows, rawInterest).toUint128();
```

## References
- `contracts/CollateralTracker.sol:503-505`, `651-656`, `951-959`, `1006-1016`, `1412`, `1505-1514`
