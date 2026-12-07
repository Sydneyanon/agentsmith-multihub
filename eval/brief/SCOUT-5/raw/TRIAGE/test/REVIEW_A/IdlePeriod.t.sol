// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";

/// H-A1: when a pool sees no swap/mint/burn/_advancePeriod for a whole week, the next period advance records
/// endSecondsPerLiquidityPeriodX128 of the OLD period at the start of the NEW period (Oracle.newPeriod uses the new
/// period's start). The skipped week(s) are credited to the old period, so positions in range are paid for more than
/// one week of a single period's rewards; sum of claims exceeds tokenTotalSupplyByPeriod[p] and drains other periods.
contract IdlePeriodTest is ScoutBase {
    uint256 aliceId;
    uint256 bobId;
    uint256 P0;

    function _setupTwoLps() internal {
        P0 = currentPeriod();
        (aliceId,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        (bobId,) = mintNfp(bob, -600, 600, 1e20, 1e20);
        notifyEmissions(1000e18); // funds P0
    }

    function _claimP0(address user, uint256 id) internal returns (uint256 got) {
        uint256 b = emissions.balanceOf(user);
        vm.prank(user);
        gauge.getPeriodReward(P0, tokenList1(address(emissions)), id, user);
        got = emissions.balanceOf(user) - b;
    }

    /// control: the pool is touched in P0+1, nothing unusual
    function test_control_activePool() public {
        _setupTwoLps();
        warpToNextPeriod(1 hours); // P0+1
        swap0For1(carol, 1e15); // advances P0
        warpToNextPeriod(1 hours); // P0+2
        notifyEmissions(1000e18); // funds P0+2
        uint256 a = _claimP0(alice, aliceId);
        uint256 b = _claimP0(bob, bobId);
        console2.log("control alice P0", a);
        console2.log("control bob   P0", b);
        console2.log("control total P0", a + b);
        assertLe(a + b, 1000e18);
    }

    /// bug: no interaction during P0+1 (e.g. the gauge got no votes, so no notify, and no trades)
    function test_idleWeek_overpaysPeriod() public {
        _setupTwoLps();
        warpToNextPeriod(1 hours); // P0+1: nothing happens
        warpToNextPeriod(1 hours); // P0+2
        notifyEmissions(1000e18); // funds P0+2; _advancePeriod closes P0 only now

        (,,, uint160 endSpl) = pool.periods(P0);
        console2.log("endSPL(P0)", endSpl);
        uint256 sa = pool.positionPeriodSecondsInRange(P0, address(nfp), aliceId, -600, 600);
        uint256 sb = pool.positionPeriodSecondsInRange(P0, address(nfp), bobId, -600, 600);
        console2.log("alice secs in P0", sa >> 96);
        console2.log("bob   secs in P0", sb >> 96);
        console2.log("sum secs (week = 604800)", (sa + sb) >> 96);

        uint256 gaugeBefore = emissions.balanceOf(address(gauge));
        uint256 a = _claimP0(alice, aliceId);
        uint256 b = _claimP0(bob, bobId);
        console2.log("idle alice P0", a);
        console2.log("idle bob   P0", b);
        console2.log("idle total P0 (supply 1000e18)", a + b);
        console2.log("gauge balance left for P0+2 (funded 1000e18)", gaugeBefore - a - b);
        // broken promise: claims for P0 exceed P0's funding
        assertGt(a + b, 1000e18, "P0 overpaid");

        // consequence: P0+2's honest rewards are no longer covered
        warpToNextPeriod(1 hours); // P0+3
        swap0For1(carol, 1e15); // closes P0+2
        uint256 owedA = gauge.periodEarned(P0 + 2, address(emissions), aliceId);
        uint256 owedB = gauge.periodEarned(P0 + 2, address(emissions), bobId);
        console2.log("P0+2 owed total", owedA + owedB);
        console2.log("gauge balance", emissions.balanceOf(address(gauge)));
        assertGt(owedA + owedB, emissions.balanceOf(address(gauge)), "gauge insolvent for P0+2");
    }

    /// two idle weeks: a single LP's seconds hit the 1-week sanity cap and it gets ZERO for P0 (loss case)
    function test_twoIdleWeeks_singleLpZeroed() public {
        P0 = currentPeriod();
        (aliceId,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        notifyEmissions(1000e18);
        warpToNextPeriod(1 hours);
        warpToNextPeriod(1 hours);
        notifyEmissions(1); // closes P0 at start of P0+2
        uint256 a = _claimP0(alice, aliceId);
        console2.log("single LP, one idle week, P0 reward", a);
        assertEq(a, 0, "single LP loses whole P0 reward (sanity cap)");
    }
}
