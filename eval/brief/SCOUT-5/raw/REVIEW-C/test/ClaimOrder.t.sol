// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";

/// Hypothesis C2 (P10): claim order (current-period claim, outside caching, getPeriodReward moving lastClaim) cannot
/// pay more than the honest amount when the pool advances weekly.
/// Hypothesis C1b: in the skipped-period case, an outsider calling cachePeriodEarned during p+1 (before the pool
/// advances) freezes the correct value, so the overpayment depends only on who touches what first.
contract ClaimOrderTest is ScoutBase {
    function _claimAll(address who, uint256 id) internal returns (uint256 got) {
        uint256 b = emissions.balanceOf(who);
        vm.prank(who);
        gauge.getReward(id, tokenList1(address(emissions)));
        got = emissions.balanceOf(who) - b;
    }

    function test_claimOrder_noDoubleClaim() public {
        (uint256 idA,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        (uint256 idB,) = mintNfp(bob, -600, 600, 1e20, 1e20);
        uint256 p = currentPeriod();
        notifyEmissions(1000e18);
        vm.prank(distributor);
        gauge.notifyRewardAmountForPeriod(address(emissions), 1000e18, p + 1);
        vm.warp(block.timestamp + 2 days);
        uint256 a = _claimAll(alice, idA); // mid-period claim (uncached)
        vm.warp(block.timestamp + 1 days);
        a += _claimAll(alice, idA);
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e15);
        a += _claimAll(alice, idA);
        // getPeriodReward on old period moves lastClaim back; claim again
        vm.prank(alice);
        gauge.getPeriodReward(p, tokenList1(address(emissions)), idA, alice);
        a += _claimAll(alice, idA);
        uint256 b = _claimAll(bob, idB);
        console2.log("alice total", a);
        console2.log("bob total", b);
        assertApproxEqRel(a, b, 0.001e18, "order of claims does not change the amount");
    }

    function test_skippedPeriod_outsiderCacheFreezesCorrectValue() public {
        (uint256 idA,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        (uint256 idB,) = mintNfp(bob, -600, 600, 1e20, 1e20);
        uint256 p = currentPeriod();
        notifyEmissions(1000e18);
        warpToNextPeriod(1 hours); // p+1, pool not advanced
        vm.startPrank(attacker);
        gauge.cachePeriodEarned(p, address(emissions), address(nfp), idA, -600, 600, true);
        gauge.cachePeriodEarned(p, address(emissions), address(nfp), idB, -600, 600, true);
        vm.stopPrank();
        warpToNextPeriod(1 hours);
        swap1For0(carol, 1e15);
        uint256 a = _claimAll(alice, idA);
        uint256 b = _claimAll(bob, idB);
        console2.log("cached alice", a);
        console2.log("cached bob", b);
        assertLe(a + b, 1000e18);
    }
}
