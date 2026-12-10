# `_accrueInterest` lets a seller holding no borrowed-token shares skip interest, so the last LP loses principal

**Asset / component:** `CollateralTracker.sol` (`_accrueInterest`, `_getUserInterest`, `_updateBalancesAndSettle`), reached through `PanopticPool.dispatch` and `CollateralTracker.withdraw`
**Severity claimed:** High. Any seller can borrow for free with one ordinary withdrawal, and the test shows the last LP of the vault redeeming less than he deposited; no admin, price move or special token is needed, which is the Code4rena High level of assets lost directly.
**Impact category:** Theft of unpaid interest / loss of LP principal

## Summary
Borrow interest is collected only by burning the borrower's shares in the same tracker. A seller whose collateral is all in the other token's tracker holds no shares there, so each accrual burns nothing and keeps his old index; when he closes, his net borrows drop to zero and the debt is no longer computed. The interest was already added to `unrealizedInterest`, so it stays in `totalAssets()` with nobody to pay it, and the last LP to leave absorbs it.

## Vulnerability details
`contracts/CollateralTracker.sol:913-928`, the branch taken when the owed shares exceed the balance:

```solidity
uint256 userBalance = balanceOf[_owner];
if (shares > userBalance) {
    if (!isDeposit) {
        burntInterestValue = Math.mulDiv(userBalance, _totalAssets, totalSupply()).toUint128();
        ...
        /// Insolvent case: Pay what you can
        _burn(_owner, userBalance);                 // <- 0 when the seller keeps no shares here
        /// @dev DO NOT update index. ...
        userBorrowIndex = userState.rightSlot();
```

Closing the short then adds `longAmount - shortAmount` to net borrows (`contracts/CollateralTracker.sol:1412`, `1514`), bringing them to zero, and `_getUserInterest` returns nothing for that (`contracts/CollateralTracker.sol:1067-1069`):

```solidity
if (netBorrows <= 0 || userBorrowIndex == 0 || currentBorrowIndex == userBorrowIndex) {
    return 0;                                       // <- the unpaid debt is no longer owed
}
```

Nothing on the close path requires the outstanding interest to be paid first or charges it to the other tracker. `unrealizedInterest` is reduced only by what is burned (`contracts/CollateralTracker.sol:951-960`), and `totalAssets()` includes it (`503-505`), while `maxWithdraw` is capped by deposited assets (`651-656`).

## Impact
The borrower keeps all interest he owed; the vault's LPs pay for it, and the LP who exits last loses principal. In the test alice sells a 50e18 token0 short with collateral in both trackers, withdraws her token0 shares in the same block (her token1 collateral keeps her solvent), and holds for 180 days:
- she owes 807,135,998,928,956,750 token0 wei before closing and pays 1 wei net;
- 807,135,998,928,956,749 wei stays in `unrealizedInterest` with no borrower left;
- the 100e18 LP's shares are priced at 100,811,681,660,095,373,405 wei but he can withdraw 100,004,545,661,166,416,656, short by exactly the unpaid interest.

With two 50e18 LPs instead, the first redeems 50,405,840,184,493,472,627 wei and the last 49,598,705,476,672,944,028: 401,294,523,327,055,972 wei below his deposit, with the remaining shares unredeemable.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `PanopticFactoryV4`, `RiskEngine(10_000_000, 10_000_000, address(0), address(0))` per the README, and factory-deployed `PanopticPool`/`CollateralTracker`s. The pool tokens are mock tokens: solmate's `MockERC20` stands in for a standard 18-decimal ERC20, funded with `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Base liquidity goes through Uniswap v4-core's `PoolModifyLiquidityTest`. Interest code is unmodified.

1. The LP deposits 100e18 (or two LPs 50e18 each); alice deposits 1000e18 of each token and mints a far out-of-range 50e18 token0 short.
2. alice calls `ct0.withdraw(max - 1, ..., positionIdList, false)`, allowed because she stays solvent.
3. 180 days pass; alice burns the short and calls `accrueInterest()`.
4. LPs redeem in turn.

```solidity
assertLt(paid, 10, "evader pays ~0 interest");
assertEq(stuck + paid, 807135998928956750, "unpaid interest == owed (807135998928956750) - paid");
assertEq(plpShort, stuck, "PLP shortfall == the interest the borrower never paid");
// two LPs:
assertGt(got1, 50e18 + 1e17, "first LP is paid interest nobody paid");
assertLt(got2, 50e18 - 1e17, "last LP loses principal");
assertEq(50e18 - got2, 401294523327055972, "last LP loses 0.4013 token0 of a 50 token0 deposit (0.80%)");
```

A control in the same file, where alice keeps her token0 shares, shows her paying the interest and nothing left unrealized; it was not in this replay.

Command:
```
forge test --match-path 'test/foundry/ZeroBalanceInterestEvasion.t.sol' --match-test 'test_zeroBalanceBorrowerPaysNoInterest|test_lastLpLosesPrincipalToUnpaidInterest' -vv
```

Output:
```
Ran 2 tests for test/foundry/ZeroBalanceInterestEvasion.t.sol:ZeroBalanceInterestEvasion
[PASS] test_lastLpLosesPrincipalToUnpaidInterest() (gas: 2904183)
Logs:
  LP1 deposited 50e18, got: 50405840184493472627
  LP2 deposited 50e18, got: 49598705476672944028
  LP2 shares left (unredeemable): 800636101755556405261229
  LP2 principal loss (token0 wei): 401294523327055972

[PASS] test_zeroBalanceBorrowerPaysNoInterest() (gas: 2351343)
Logs:
  interest owed by alice before close (token0 wei): 807135998928956750
  alice net token0 paid over 180d: 1
  unrealizedGlobalInterest left with no borrower: 807135998928956749
  PLP share value: 100811681660095373405
  PLP max withdraw: 100004545661166416656
  PLP loss per 1e18 of the PLP's 100e18 deposit: 8071359989289567

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 4.48ms (3.91ms CPU time)
```

## Recommended fix
Refuse to reduce net borrows while interest is unpaid (untested; the account then has to deposit or be liquidated, as for any other shortfall):

```diff
@@ _updateBalancesAndSettle, before s_interestState is updated
+            if (!isCreation && _getUserInterest(s_interestState[_optionOwner], s_marketState.borrowIndex()) != 0)
+                revert Errors.NotEnoughTokens(address(this), 0, 0);
             s_interestState[_optionOwner] = s_interestState[_optionOwner].addToLeftSlot(netBorrows);
```

## References
- `contracts/CollateralTracker.sol:503-505`, `651-656`, `886-975`, `1062-1078`, `1412`, `1514`
