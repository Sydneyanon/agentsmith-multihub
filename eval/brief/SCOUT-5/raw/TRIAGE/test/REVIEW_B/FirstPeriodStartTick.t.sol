// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";

/// REVIEW-B H2: initialize() runs _advancePeriod before slot0 is written, so the first period's startTick is 0 whatever
/// the real price. Check whether period seconds in the first period (and the next) are still right for a pool
/// initialized at tick -5000, with ranges whose ticks lie between the real tick and 0, and tick crossings.
contract FirstPeriodStartTickTest is ScoutBase {
    uint256 internal constant P0 = START / WEEK;
    RamsesV3Pool internal q;

    function _sp(int24 t) internal pure returns (uint160) {
        return TickMath.getSqrtRatioAtTick(t);
    }

    function test_firstPeriodNonZeroTick() public {
        q = RamsesV3Pool(factory.createPool(address(token0), address(token1), 50, _sp(-5000)));
        (, int24 st,,) = q.periods(P0);
        console2.log("P0 startTick recorded", int256(st));
        uint128 L = 1e21;
        vm.prank(alice);
        router.mint(address(q), alice, 0, -6000, -4000, L);
        vm.prank(bob);
        router.mint(address(q), bob, 0, -5500, -4500, L);

        vm.warp(START + 3 days);
        vm.prank(carol);
        router.swapExact1For0(address(q), 1e30, carol, _sp(-4400)); // bob out of range
        vm.warp(START + 4 days);
        vm.prank(carol);
        router.swapExact0For1(address(q), 1e30, carol, _sp(-5000)); // back in range
        vm.warp((P0 + 1) * WEEK + 1 hours);
        q._advancePeriod();

        uint256 a = q.positionPeriodSecondsInRange(P0, alice, 0, -6000, -4000);
        uint256 b = q.positionPeriodSecondsInRange(P0, bob, 0, -5500, -4500);
        console2.log("alice P0 seconds", a >> 96);
        console2.log("bob   P0 seconds", b >> 96);
        assertApproxEqRel(a, uint256(3.5 days) << 96, 0.001e18);
        assertApproxEqRel(b, uint256(2.5 days) << 96, 0.001e18);

        // next period: both untouched, in range the whole time until P2
        vm.warp((P0 + 2) * WEEK + 1 hours);
        q._advancePeriod();
        uint256 a1 = q.positionPeriodSecondsInRange(P0 + 1, alice, 0, -6000, -4000);
        uint256 b1 = q.positionPeriodSecondsInRange(P0 + 1, bob, 0, -5500, -4500);
        console2.log("alice P1 seconds", a1 >> 96);
        console2.log("bob   P1 seconds", b1 >> 96);
        assertApproxEqRel(a1, uint256(3.5 days) << 96, 0.001e18);
        assertApproxEqRel(b1, uint256(3.5 days) << 96, 0.001e18);
    }
}
