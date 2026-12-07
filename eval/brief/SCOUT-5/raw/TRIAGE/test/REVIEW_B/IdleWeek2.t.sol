// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";

/// REVIEW-B H1 variants: (a) a single in-range LP gets 2 weeks of seconds for the period before an idle week, which
/// the 1-week sanity cap turns into 0: the whole period's reward is locked. (b) rewards pre-funded for the idle week
/// itself (notifyRewardAmountNextPeriod, which does not advance the pool) pay nothing: periods[idle] is never written.
/// Periods are absolute constants (block.timestamp reads after vm.warp in the same function can be stale under via-ir).
contract IdleWeek2Test is ScoutBase {
    uint256 internal constant P0 = START / WEEK;
    uint256 internal constant P1 = P0 + 1;
    uint256 internal constant P2 = P0 + 2;
    uint256 internal constant P3 = P0 + 3;

    function test_singleLpLosesPeriodBeforeIdleWeek() public {
        (uint256 id,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        vm.warp(P1 * WEEK + 1);
        notifyEmissions(1000e18);
        // P2 idle
        vm.warp(P3 * WEEK + 1 hours);
        swap0For1(carol, 1e15); // advances the pool period
        uint256 sec = pool.positionPeriodSecondsInRange(P1, address(nfp), id, -600, 600);
        console2.log("P1 seconds (X96 >> 96)", sec >> 96);
        console2.log("funded P1", gauge.tokenTotalSupplyByPeriod(P1, address(emissions)));
        uint256 b = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getPeriodReward(P1, tokenList1(address(emissions)), id, alice);
        uint256 got = emissions.balanceOf(alice) - b;
        console2.log("alice P1 reward (fair ~1000e18)", got);
        assertEq(gauge.tokenTotalSupplyByPeriod(P1, address(emissions)), 1000e18);
        assertEq(got, 0, "sole LP gets nothing for P1");
        assertEq(emissions.balanceOf(address(gauge)), 1000e18, "P1 emissions stuck in gauge");
    }

    function test_control_singleLpWithAdvance() public {
        (uint256 id,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        vm.warp(P1 * WEEK + 1);
        notifyEmissions(1000e18);
        vm.warp(P2 * WEEK + 1 hours);
        pool._advancePeriod();
        vm.warp(P3 * WEEK + 1 hours);
        swap0For1(carol, 1e15);
        uint256 b = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getPeriodReward(P1, tokenList1(address(emissions)), id, alice);
        uint256 got = emissions.balanceOf(alice) - b;
        console2.log("control alice P1 reward", got);
        assertApproxEqRel(got, 1000e18, 0.001e18);
    }

    function test_fundedIdleWeekPaysNothing() public {
        (uint256 id,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        vm.warp(P1 * WEEK + 1);
        notifyEmissions(1); // P1 advanced normally
        vm.prank(distributor);
        gauge.notifyRewardAmountNextPeriod(address(emissions), 1000e18); // funds P2, no pool advance
        // P2 idle
        vm.warp(P3 * WEEK + 1 hours);
        swap0For1(carol, 1e15);
        uint256 sec = pool.positionPeriodSecondsInRange(P2, address(nfp), id, -600, 600);
        console2.log("P2 (idle) seconds (X96 >> 96)", sec >> 96);
        console2.log("funded P2", gauge.tokenTotalSupplyByPeriod(P2, address(emissions)));
        uint256 b = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getPeriodReward(P2, tokenList1(address(emissions)), id, alice);
        uint256 got = emissions.balanceOf(alice) - b;
        console2.log("alice P2 reward (fair ~1000e18)", got);
        assertEq(gauge.tokenTotalSupplyByPeriod(P2, address(emissions)), 1000e18);
        assertEq(got, 0);
    }
}
