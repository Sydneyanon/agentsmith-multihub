# `realizeRestakerInterest()` distributes a zero reward when vault liquidity is zero, so `repay()` and `liquidate()` revert

### Summary
When the cap vault has no available balance for an asset, `BorrowLogic.realizeRestakerInterest()` realizes 0 and defers the rest, but still calls `Delegation.distributeRewards()`. That forwards a 0 amount to the Symbiotic staker rewards contract, which reverts on 0. `repay()` and `liquidate()` call this function first, so agents cannot repay and liquidators cannot liquidate that asset while the vault is empty. Any account can empty it with the permissionless `Lender.realizeInterest()`.

### Root Cause
In [`BorrowLogic.sol:258-268`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/BorrowLogic.sol#L258-L268), `maxRestakerRealization()` handles an empty vault (or a paused reserve) by deferring all accrued interest:

```solidity
        realization = accruedInterest;
        if (reserve.paused) {
            unrealizedInterest = realization;
            realization = 0;
        } else if (realization > reserves) {
            unrealizedInterest = realization - reserves;
            realization = reserves;          // <- 0 when availableBalance == 0
        }
```

But [`BorrowLogic.sol:210-218`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/BorrowLogic.sol#L210-L218) returns early only when both parts are 0, and then distributes anyway:

```solidity
        if (realizedInterest == 0 && unrealizedInterest == 0) return 0;
        ...
        IVault(reserve.vault).borrow(_asset, realizedInterest, $.delegation);
        IDelegation($.delegation).distributeRewards(_agent, _asset);   // <- runs with 0 realized
```

[`Delegation.sol:57-64`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/delegation/Delegation.sol#L57-L64) and [`SymbioticNetworkMiddleware.sol:116-124`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/delegation/providers/symbiotic/SymbioticNetworkMiddleware.sol#L116-L124) forward the contract balance with no zero check:

```solidity
        uint256 _amount = IERC20(_token).balanceOf(address(this));
        ...
        IStakerRewards(stakerRewarder).distributeRewards(
            $.network, _token, _amount, abi.encode(uint48(block.timestamp - 1), $.feeAllowed, "", "")
        );
```

Symbiotic's `DefaultStakerRewards.distributeRewards()` (`@symbioticfi/rewards`, `src/contracts/defaultStakerRewards/DefaultStakerRewards.sol`) reverts with `InsufficientReward()` when `amount == 0`. `repay()` calls `realizeRestakerInterest()` first ([`BorrowLogic.sol:104`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/BorrowLogic.sol#L104)), and `liquidate()` goes through `repay()` ([`LiquidationLogic.sol:81`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/LiquidationLogic.sol#L81)).

### Internal Pre-conditions
1. The cap vault's `availableBalance(asset)` is 0. In the test this happens either when an agent borrows all liquidity, or when any account calls `Lender.realizeInterest()` after interest has built up (9,000 USDC borrowed from a 10,000 USDC vault, then 365 days).
2. The agent has accrued restaker interest since its last realization (some time has passed).

### External Pre-conditions
None.

### Attack Path
1. An agent borrows 9,000 USDC from the 10,000 USDC vault; 365 days pass.
2. Any account calls `Lender.realizeInterest(usdc)`, which borrows the accrued interest out of the vault ([`BorrowLogic.sol:186-190`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/BorrowLogic.sol#L186-L190)). The test asserts `availableBalance(usdc) == 0`.
3. The agent calls `repay(usdc, 1000e6, agent)`: it reverts with `InsufficientReward`.
4. Second scenario (vault fully borrowed, agent made unhealthy, window opened, 2 hours later): a liquidator calls `liquidate(agent, usdc, 5000e6)`: it reverts with `InsufficientReward`.

### Impact
Agents cannot repay, and liquidators cannot liquidate an agent, in that asset while the vault's available balance is 0, although interest keeps accruing on the agent. This lasts until someone adds liquidity of that asset to the vault. Repayments are the inflow that would restore liquidity for cUSD holders, so the block hits exactly when the vault needs it. The same revert occurs whenever the admin pauses a reserve (`test_A01`), a state `maxRestakerRealization()` is written to handle. Repay and liquidate are core functions; the contest README places "Breaks core contract functionality" under Medium.

### PoC
Put both files in `cap-contracts/test/review/A/`. The test replaces the repo's no-op `MockNetworkMiddleware` (via `vm.etch`) with `StrictMockNetworkMiddleware`, which forwards its whole balance like the real middleware and reverts on 0 like `DefaultStakerRewards`.

```solidity
function test_A02b_realizeInterestThenRepayReverts() public {
    _useStrictMiddleware();
    vm.prank(agent);
    lender.borrow(address(usdc), 9000e6, agent);
    vm.warp(block.timestamp + 365 days);
    vm.prank(makeAddr("griefer"));
    lender.realizeInterest(address(usdc));
    assertEq(cUSD.availableBalance(address(usdc)), 0);
    usdc.mint(agent, 1000e6);
    vm.startPrank(agent);
    usdc.approve(address(lender), 1000e6);
    vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
    lender.repay(address(usdc), 1000e6, agent);
    vm.stopPrank();
}

function test_A02_fullUtilisation_repayAndLiquidateRevert() public {
    _useStrictMiddleware();
    vm.prank(agent);
    lender.borrow(address(usdc), type(uint256).max, agent); // takes all available USDC
    assertEq(cUSD.availableBalance(address(usdc)), 0);
    vm.warp(block.timestamp + 1 days);
    // ... repay(usdc, 1000e6, agent) reverts with InsufficientReward (full test in the file) ...
    mw.setMockCoverage(agent, 12_000e8);
    mw.setMockSlashableCollateral(agent, 12_000e8);
    (,,,,, uint256 health) = lender.agent(agent);
    assertLt(health, 1e27);
    lender.openLiquidation(agent);
    vm.warp(block.timestamp + 2 hours);
    address liq = env.testUsers.liquidator;
    usdc.mint(liq, 5000e6);
    vm.startPrank(liq);
    usdc.approve(address(lender), 5000e6);
    vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
    lender.liquidate(agent, address(usdc), 5000e6);
    vm.stopPrank();
}
```

Run (from `cap-contracts/`): `forge test --offline --match-path 'test/review/A/*.t.sol' -vv`

Result: `test_A01_pausedReserve_repayReverts`, `test_A02_fullUtilisation_repayAndLiquidateRevert` and `test_A02b_realizeInterestThenRepayReverts` pass.

### Mitigation
Untested:
```diff
         IDebtToken(reserve.debtToken).mint(_agent, realizedInterest + unrealizedInterest);
-        IVault(reserve.vault).borrow(_asset, realizedInterest, $.delegation);
-        IDelegation($.delegation).distributeRewards(_agent, _asset);
+        if (realizedInterest > 0) {
+            IVault(reserve.vault).borrow(_asset, realizedInterest, $.delegation);
+            IDelegation($.delegation).distributeRewards(_agent, _asset);
+        }
         emit RealizeInterest(_asset, realizedInterest, $.delegation);
```
