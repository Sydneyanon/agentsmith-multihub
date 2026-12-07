// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";

/// Hypothesis H-SKIP: when no pool interaction (swap/mint/burn/notify/_advancePeriod) happens during a whole period,
/// _advancePeriod / swap's inline rollover extrapolates the observation to the start of the CURRENT period and stores
/// that value as periods[lastPeriod].endSecondsPerLiquidityPeriodX128. The old period's "end" then includes the idle
/// weeks, so every in-range position is credited the idle weeks' seconds for the old period.
contract PeriodSkipTest is ScoutBase {
    int24 constant LO = -600;
    int24 constant HI = 600;
    uint128 constant LIQ = 1e21;

    function _claim(address owner) internal returns (uint256 got) {
        uint256 b = emissions.balanceOf(owner);
        vm.prank(owner);
        gauge.getReward(owner, 0, LO, HI, tokenList1(address(emissions)), owner);
        got = emissions.balanceOf(owner) - b;
    }

    function _setupTwoLPs() internal returns (uint256 p) {
        mintDirect(alice, alice, 0, LO, HI, LIQ);
        mintDirect(bob, bob, 0, LO, HI, LIQ);
        p = currentPeriod();
        notifyEmissions(1000e18); // period p funding (also advances pool period, already p)
        // other funds held by the gauge: rewards pre-funded for a later period (p+3) by an incentive provider
        vm.prank(distributor);
        gauge.notifyRewardAmountForPeriod(address(emissions), 1000e18, p + 3);
        swap0For1(carol, 1e17);
    }

    /// control: a swap happens in period p+1, so period p is closed at its true end.
    function test_control_activityEveryPeriod() public {
        uint256 p = _setupTwoLPs();
        warpToNextPeriod(1 hours); // p+1
        swap1For0(carol, 1e17);
        warpToNextPeriod(1 hours); // p+2
        swap0For1(carol, 1e17);
        uint256 a = _claim(alice);
        uint256 b = _claim(bob);
        console2.log("control alice", a);
        console2.log("control bob", b);
        console2.log("period", p);
        assertLe(a + b, 1000e18, "control within funding");
        assertApproxEqRel(a + b, uint256(1000e18) * 6 / 7, 0.01e18);
    }

    /// break: nobody touches the pool during p+1; the first interaction is in p+2.
    function test_idlePeriodInflatesPreviousPeriod() public {
        uint256 p = _setupTwoLPs();
        warpToNextPeriod(1 hours); // p+1, idle
        warpToNextPeriod(1 hours); // p+2
        swap0For1(carol, 1e17); // first interaction since p: rolls p -> p+2
        (, , , uint160 endP) = pool.periods(p);
        (, , , uint160 endP1) = pool.periods(p + 1);
        console2.log("endSPL(p)", endP);
        console2.log("endSPL(p+1) (never written)", endP1);
        uint256 secA = pool.positionPeriodSecondsInRange(p, alice, 0, LO, HI);
        uint256 secB = pool.positionPeriodSecondsInRange(p, bob, 0, LO, HI);
        console2.log("alice seconds in p (s)", secA >> 96);
        console2.log("bob seconds in p (s)", secB >> 96);
        uint256 gaugeBefore = emissions.balanceOf(address(gauge));
        uint256 a = _claim(alice);
        uint256 b = _claim(bob);
        console2.log("alice claimed", a);
        console2.log("bob claimed", b);
        console2.log("gauge balance before / after", gaugeBefore, emissions.balanceOf(address(gauge)));
        // honest: 6/7 of 1000 split two ways (they were alone in range 6 of 7 days of period p)
        assertGt(a + b, 1000e18, "claims for period p exceed period p's funding");
        // the p+3 incentive is now under-collateralised
        assertLt(emissions.balanceOf(address(gauge)), 1000e18, "p+3 funding partly drained");
    }

    /// single LP alone: credited > 1 week -> sanity cap zeroes it: LP loses the whole period's reward.
    function test_idlePeriodSingleLPZeroed() public {
        mintDirect(alice, alice, 0, LO, HI, LIQ);
        uint256 p = currentPeriod();
        notifyEmissions(1000e18);
        warpToNextPeriod(1 hours);
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e17);
        uint256 a = _claim(alice);
        console2.log("single LP claimed for p", a, "period", p);
        assertEq(a, 0, "single LP loses whole period");
    }
}
