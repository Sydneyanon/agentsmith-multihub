// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";

/// Hypothesis C1: when a whole period passes with no pool interaction, the late _advancePeriod/swap records
/// periods[p].endSecondsPerLiquidityPeriodX128 as the value at the START of the current period (Oracle.newPeriod
/// extrapolates to period*WEEK-1 of the NEW period), so period p's in-range seconds include the skipped period too.
/// Effects: (a) several LPs together claim more than tokenTotalSupplyByPeriod[p] (paid from other periods' funds);
/// (b) a lone LP exceeds the 1-week sanity cap and gets 0.
contract SkippedPeriodTest is ScoutBase {
    function _setupTwoLps() internal returns (uint256 idA, uint256 idB, uint256 p) {
        (idA,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        (idB,) = mintNfp(bob, -600, 600, 1e20, 1e20);
        p = currentPeriod();
        notifyEmissions(1000e18); // funds period p (also advances pool to p)
        // other funds in the gauge: incentives for period p+2, owned by future claimants
        vm.prank(distributor);
        gauge.notifyRewardAmountForPeriod(address(emissions), 1000e18, p + 2);
    }

    function _claim(address who, uint256 id, uint256 period) internal returns (uint256 got) {
        uint256 b = emissions.balanceOf(who);
        vm.prank(who);
        gauge.getPeriodReward(period, tokenList1(address(emissions)), id, who);
        got = emissions.balanceOf(who) - b;
    }

    /// Control: pool touched every week -> the two LPs share ~6/7 of 1000 for period p.
    function test_control_weeklyActivity() public {
        (uint256 idA, uint256 idB, uint256 p) = _setupTwoLps();
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e15); // advances to p+1
        warpToNextPeriod(1 hours);
        swap1For0(carol, 1e15); // advances to p+2
        uint256 a = _claim(alice, idA, p);
        uint256 b = _claim(bob, idB, p);
        console2.log("control alice", a);
        console2.log("control bob", b);
        assertLe(a + b, 1000e18);
    }

    /// Attack/failure: no interaction during p+1. Total claimed for period p exceeds its funding.
    function test_skippedPeriod_overpays() public {
        (uint256 idA, uint256 idB, uint256 p) = _setupTwoLps();
        warpToNextPeriod(1 hours); // into p+1: nobody touches the pool
        warpToNextPeriod(1 hours); // into p+2
        swap1For0(carol, 1e15); // first interaction: advances p -> p+2 directly
        uint256 a = _claim(alice, idA, p);
        uint256 b = _claim(bob, idB, p);
        uint256 a1 = _claim(alice, idA, p + 1);
        console2.log("supply p", gauge.tokenTotalSupplyByPeriod(p, address(emissions)));
        console2.log("alice p", a);
        console2.log("bob p", b);
        console2.log("alice p+1", a1);
        console2.log("gauge balance left (p+2 funding was 1000e18)", emissions.balanceOf(address(gauge)));
        assertGt(a + b, 1000e18, "claims for period p exceed its funding");
    }

    /// Lone LP: in range for > 1 week of seconds -> sanity cap zeroes the whole period's reward.
    function test_skippedPeriod_loneLpLoses() public {
        (uint256 id,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        uint256 p = currentPeriod();
        notifyEmissions(1000e18);
        warpToNextPeriod(1 hours);
        warpToNextPeriod(1 hours);
        swap1For0(carol, 1e15);
        uint256 got = _claim(alice, id, p);
        console2.log("lone alice p", got);
        assertEq(got, 0, "lone LP gets nothing for period p");
        assertEq(emissions.balanceOf(address(gauge)), 1000e18, "reward stuck");
    }
}
