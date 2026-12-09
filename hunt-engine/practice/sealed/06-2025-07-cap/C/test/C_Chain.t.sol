// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { TestDeployer } from "../../deploy/TestDeployer.sol";
import { MockNetworkMiddleware } from "../../mocks/MockNetworkMiddleware.sol";
import { ValidationLogic } from "../../../contracts/lendingPool/libraries/ValidationLogic.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { console } from "forge-std/console.sol";

contract C_ChainTest is TestDeployer {
    address agent;
    address agent2;
    address cUsdHolder = makeAddr("cUsdHolder");
    MockNetworkMiddleware mw;

    function useMockBackingNetwork() internal pure override returns (bool) {
        return true;
    }

    function setUp() public {
        _deployCapTestEnvironment();
        agent = env.testUsers.agents[0];
        agent2 = env.testUsers.agents[1];
        mw = MockNetworkMiddleware(env.symbiotic.networkAdapter.networkMiddleware);
        vm.startPrank(cUsdHolder);
        _initTestUserMintCapToken(usdVault, address(usdc), cUsdHolder, 20_000e6);
        vm.stopPrank();
    }

    function _health(address a) internal view returns (uint256 h) {
        (,,,,, h) = lender.agent(a);
    }

    function _liq(address who, uint256 amt) internal returns (uint256 v) {
        usdc.mint(who, amt);
        vm.startPrank(who);
        usdc.approve(address(lender), amt);
        v = lender.liquidate(agent, address(usdc), amt);
        vm.stopPrank();
    }

    // C-S01: liquidate() decides to close the liquidation window from health measured AFTER the repay
    // but BEFORE the slash. A small liquidation closes the window although the agent is still unhealthy
    // once the slash is applied; the next liquidator must reopen and wait the grace period again and the
    // ramped bonus restarts from zero. The agent itself can be the caller (gets its own slashed collateral).
    function test_C01_liquidationClosesWindowWhileUnhealthy() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 7000e8);
        mw.setMockSlashableCollateral(agent, 7000e8);
        assertLt(_health(agent), 1e27, "unhealthy");
        lender.openLiquidation(agent);
        vm.warp(block.timestamp + 7 hours); // past 1h grace, bonus ramping
        uint256 b = lender.bonus(agent);
        assertGt(b, 0);

        // the agent itself (untrusted) liquidates a small amount
        uint256 v = _liq(agent, 200e6);
        console.log("value slashed to caller (8dec):", v);
        assertEq(lender.liquidationStart(agent), 0, "window closed");
        uint256 hAfter = _health(agent);
        console.log("health after liquidation:", hAfter);
        assertLt(hAfter, 1e27, "agent still unhealthy after window closed");

        // an honest liquidator now cannot liquidate: window expired/closed
        usdc.mint(env.testUsers.liquidator, 1000e6);
        vm.startPrank(env.testUsers.liquidator);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert(ValidationLogic.LiquidationExpired.selector);
        lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();

        // reopening restarts grace: still blocked for 1 hour, bonus back to 0
        lender.openLiquidation(agent);
        assertEq(lender.bonus(agent), 0, "bonus reset");
        vm.startPrank(env.testUsers.liquidator);
        vm.expectRevert(ValidationLogic.GracePeriodNotOver.selector);
        lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();
    }

    // C-S01 repeated: the agent repeats the trick each time the window is reopened and grace ends,
    // keeping itself unhealthy-but-unliquidated by honest liquidators across several cycles.
    function test_C01b_repeatedWindowResets() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 7000e8);
        mw.setMockSlashableCollateral(agent, 7000e8);
        uint256 cycles;
        for (uint256 i; i < 6; ++i) {
            if (_health(agent) >= 1e27) break;
            lender.openLiquidation(agent);
            vm.warp(block.timestamp + 1 hours + 1);
            (,, uint256 debt,,,) = lender.agent(agent);
            (uint256 cov,,,,,) = lender.agent(agent);
            // smallest amount that makes pre-slash health >= 1: debt - cov*0.7 (8dec usd -> 6dec usdc), +1 usdc
            uint256 x = (debt - cov * 7 / 10) / 100 + 1e6;
            _liq(agent, x);
            if (lender.liquidationStart(agent) == 0 && _health(agent) < 1e27) cycles++;
        }
        console.log("cycles closed while unhealthy:", cycles);
        assertGe(cycles, 2);
    }

    // C-S02: repay routes an agent's own (unrealized) vault interest to the vault as principal
    // because the interest split compares against the GLOBAL reserve.debt, not the agent's debt.
    // interestReceiver (FeeAuction -> stcUSD) receives nothing from a full repayment while other
    // agents still owe.
    function test_C02_repayInterestRoutedToVaultWhenOthersOwe() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 1000e6, agent);
        vm.prank(agent2);
        lender.borrow(address(usdc), 1000e6, agent2);
        vm.warp(block.timestamp + 365 days);
        lender.realizeRestakerInterest(agent, address(usdc));
        (,, address debtToken, address interestReceiver,,,) = lender.reservesData(address(usdc));
        uint256 bal = IERC20(debtToken).balanceOf(agent);
        uint256 recvBefore = usdc.balanceOf(interestReceiver);
        uint256 borrowsBefore = cUSD.totalBorrows(address(usdc));
        usdc.mint(agent, bal);
        vm.startPrank(agent);
        usdc.approve(address(lender), bal);
        lender.repay(address(usdc), bal, agent);
        vm.stopPrank();
        assertEq(IERC20(debtToken).balanceOf(agent), 0, "fully repaid");
        uint256 got = usdc.balanceOf(interestReceiver) - recvBefore;
        uint256 vaultDrop = borrowsBefore - cUSD.totalBorrows(address(usdc));
        console.log("agent paid:", bal);
        console.log("interestReceiver got:", got);
        console.log("vault totalBorrows reduced by:", vaultDrop);
        assertEq(got, 0, "no vault interest reached interestReceiver");
        assertGt(vaultDrop, 1000e6 + 1, "vault credited more than principal + restaker part");
    }

    // C-S04: Delegation.slashTimestamp computes (epoch() - 1) * epochDuration and underflows while
    // block.timestamp < epochDuration (epoch 0); coverage()/slashableCollateral() then revert.
    function test_C04_slashTimestampUnderflowEpochZero() public {
        uint256 ed = delegation.epochDuration();
        vm.warp(ed - 1);
        vm.expectRevert();
        delegation.slashTimestamp(agent);
    }
}
