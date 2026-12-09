# `liquidate()` closes the liquidation window using pre-slash health, locking liquidators out of unhealthy agents

### Summary
`LiquidationLogic.liquidate()` re-reads the agent's health after the debt is repaid but before the agent's collateral is slashed, and closes the liquidation window if that health is at least 1. The slash then lowers coverage, so the agent ends the call unhealthy with no open window. Other liquidators revert until someone reopens the window and the grace period passes again, and the bonus restarts from 0. The agent itself can trigger this with a small self-liquidation, once per window.

### Root Cause
In [`LiquidationLogic.sol:81-93`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/LiquidationLogic.sol#L81-L93) the window is closed between the repay and the slash:

```solidity
        liquidated = BorrowLogic.repay(
            $,
            ILender.RepayParams({ agent: params.agent, asset: params.asset, amount: liquidated, caller: params.caller })
        );

        (,,,,, health) = ViewLogic.agent($, params.agent);
        if (health >= 1e27) _closeLiquidation($, params.agent);   // <- coverage still includes the collateral slashed below

        liquidatedValue =
            (liquidated + (liquidated * bonus / 1e27)) * assetPrice / (10 ** $.reservesData[params.asset].decimals);
        if (totalSlashableCollateral < liquidatedValue) liquidatedValue = totalSlashableCollateral;

        if (liquidatedValue > 0) IDelegation($.delegation).slash(params.agent, params.caller, liquidatedValue);
```

With `liquidationStart = 0`, [`ValidationLogic.sol:91-95`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/ValidationLogic.sol#L91-L95) rejects every non-emergency liquidation (`block.timestamp >= 0 + expiry`), and a reopened window must wait `grace` again.

### Internal Pre-conditions
1. The agent is unhealthy but not in the emergency zone (test: 5,000 USDC debt, 7,000 USD coverage, liquidation threshold 0.7 from [`DeployMocks.sol:60`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/test/deploy/service/DeployMocks.sol#L60); emergency threshold 0.9, grace 1 hour, expiry 1 day, bonus cap 0.1 from [`DeployInfra.sol:41`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/deploy/service/DeployInfra.sol#L41)).
2. A liquidation window is open and past its grace period.

### External Pre-conditions
None.

### Attack Path
1. The agent borrows 5,000 USDC; its coverage falls to 7,000 USD. Health = 7,000 × 0.7 / 5,000 = 0.98 (asserted < 1); emergency check 7,000 × 0.9 / 5,000 = 1.26, so the grace rules apply.
2. Anyone opens the window; 7 hours pass; the bonus is above 0 (asserted).
3. The agent calls `liquidate(agent, usdc, 200e6)` on itself. Health after the repay, before the slash: 7,000 × 0.7 / 4,800 = 1.02, so the window closes (asserted `liquidationStart == 0`). The slash then removes 200 × (1 + bonus) of coverage; the test asserts health is below 1 afterwards.
4. An honest liquidator calls `liquidate(agent, usdc, 1000e6)`: reverts `LiquidationExpired`.
5. Reopening sets the bonus to 0 (asserted) and `liquidate` reverts `GracePeriodNotOver`.
6. `test_C01b` repeats steps 2-3 over 6 windows and asserts that at least 2 of them closed while the agent was still unhealthy.

(The arithmetic ignores the interest accrued in the 7 hours, which the test includes.)

### Impact
While the agent stays below health 1, honest liquidators cannot liquidate it: each self-liquidation closes the window, and every new window costs a full grace period (1 hour) and restarts the bonus at 0. The agent decides when this happens and receives the slashed collateral, bonus included, from its own restakers ([`LiquidationLogic.sol:89-93`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/LiquidationLogic.sol#L89-L93) pays `params.caller`). The delay is bounded: emergency liquidation (coverage × 0.9 below debt) skips the window, and each cycle repays some debt. Liquidation of unhealthy agents is core functionality; the README places breaking core functionality under Medium.

### PoC
Put `C_Chain.t.sol` in `cap-contracts/test/review/C/`. It uses the repo's `MockNetworkMiddleware`; coverage is set through it, and its `slash` lowers coverage by the slashed share, as a Symbiotic slash lowers the vault's stake.

```solidity
function test_C01_liquidationClosesWindowWhileUnhealthy() public {
    vm.prank(agent);
    lender.borrow(address(usdc), 5000e6, agent);
    mw.setMockCoverage(agent, 7000e8);
    mw.setMockSlashableCollateral(agent, 7000e8);
    assertLt(_health(agent), 1e27, "unhealthy");
    lender.openLiquidation(agent);
    vm.warp(block.timestamp + 7 hours); // past 1h grace, bonus ramping
    assertGt(lender.bonus(agent), 0);

    _liq(agent, 200e6);                  // the agent liquidates itself
    assertEq(lender.liquidationStart(agent), 0, "window closed");
    assertLt(_health(agent), 1e27, "agent still unhealthy after window closed");

    usdc.mint(env.testUsers.liquidator, 1000e6);
    vm.startPrank(env.testUsers.liquidator);
    usdc.approve(address(lender), 1000e6);
    vm.expectRevert(ValidationLogic.LiquidationExpired.selector);
    lender.liquidate(agent, address(usdc), 1000e6);
    vm.stopPrank();

    lender.openLiquidation(agent);
    assertEq(lender.bonus(agent), 0, "bonus reset");
    vm.startPrank(env.testUsers.liquidator);
    vm.expectRevert(ValidationLogic.GracePeriodNotOver.selector);
    lender.liquidate(agent, address(usdc), 1000e6);
    vm.stopPrank();
}
```

Run (from `cap-contracts/`): `forge test --offline --match-path 'test/review/C/*.t.sol' -vv`

Result: `test_C01_liquidationClosesWindowWhileUnhealthy` and `test_C01b_repeatedWindowResets` pass.

### Mitigation
Decide on closing after the slash (untested):
```diff
-        (,,,,, health) = ViewLogic.agent($, params.agent);
-        if (health >= 1e27) _closeLiquidation($, params.agent);
-
         liquidatedValue =
             (liquidated + (liquidated * bonus / 1e27)) * assetPrice / (10 ** $.reservesData[params.asset].decimals);
         if (totalSlashableCollateral < liquidatedValue) liquidatedValue = totalSlashableCollateral;

         if (liquidatedValue > 0) IDelegation($.delegation).slash(params.agent, params.caller, liquidatedValue);
+
+        (,,,,, health) = ViewLogic.agent($, params.agent);
+        if (health >= 1e27) _closeLiquidation($, params.agent);
```
