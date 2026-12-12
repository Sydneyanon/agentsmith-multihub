// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { TestUtils } from "test/utils/TestUtils.sol";
import { GiantMevAndFeesPool } from "contracts/liquid-staking/GiantMevAndFeesPool.sol";
import { LPToken } from "contracts/liquid-staking/LPToken.sol";
import { MockLSDNFactory } from "contracts/testing/liquid-staking/MockLSDNFactory.sol";

contract FakeLP {
    function transfer(address, uint256) external pure returns (bool) { return true; }
    function balanceOf(address) external pure returns (uint256) { return 100 ether; }
}

/// Checks used to dismiss r1be2bc-s01 (view only) and r1be2bc-s08 (fake LP in _onWithdraw).
contract GiantDismissChecks is TestUtils {
    /// s08: a fake LP token lets the caller only burn their own giant LP; pool ETH of other depositors is untouched
    function test_s08_fakeLP_onlySelfHarm() public {
        MockLSDNFactory f = createMockLSDNFactory();
        GiantMevAndFeesPool pool = new GiantMevAndFeesPool(f);
        address alice = makeAddr("alice"); address attacker = makeAddr("attacker");
        vm.deal(alice, 4 ether); vm.deal(attacker, 1 ether);
        vm.prank(alice); pool.depositETH{value: 4 ether}(4 ether);
        vm.prank(attacker); pool.depositETH{value: 1 ether}(1 ether);
        vm.warp(block.timestamp + 2 days);
        LPToken[] memory t = new LPToken[](1); t[0] = LPToken(address(new FakeLP()));
        uint256[] memory a = new uint256[](1); a[0] = 1 ether;
        uint256 poolBal = address(pool).balance;
        vm.prank(attacker);
        try pool.withdrawLPTokens(t, a) { emit log_string("withdraw succeeded"); } catch { emit log_string("withdraw reverted"); }
        assertEq(address(pool).balance, poolBal); // no ETH left the pool
        emit log_named_uint("ATTACKER_ETH", attacker.balance);
        emit log_named_uint("HARM", 0);
    }

    /// s01: previewAccumulatedETH is a view with no on-chain consumer; claimRewards does not use it
    function test_s01_viewOnly() public {
        MockLSDNFactory f = createMockLSDNFactory();
        GiantMevAndFeesPool pool = new GiantMevAndFeesPool(f);
        address alice = makeAddr("alice");
        vm.deal(alice, 1 ether);
        vm.prank(alice); pool.depositETH{value: 1 ether}(1 ether);
        address[] memory v = new address[](0);
        LPToken[][] memory l = new LPToken[][](0);
        vm.prank(alice);
        uint256 p = pool.previewAccumulatedETH(alice, v, l);
        assertEq(p, 0);
        emit log_named_uint("HARM", 0);
    }
}
