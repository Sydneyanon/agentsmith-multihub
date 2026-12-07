// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {INonfungiblePositionManager as INfp} from "../../../contracts/CL/periphery/interfaces/INonfungiblePositionManager.sol";

/// H-BURN: a position fully burned inside a period loses that period's reward once the period is closed, because
/// positionPeriodSecondsInRange reverts (gauge.cachePeriodEarned treats the revert as 0).
contract BurnedPositionTest is ScoutBase {
    int24 constant WLO = -887270;
    int24 constant WHI = 887270;

    function _secs(uint256 p, address o, int24 lo, int24 hi) internal view returns (bool ok, uint256 s) {
        try pool.positionPeriodSecondsInRange(p, o, 0, lo, hi) returns (uint256 x) {
            return (true, x >> 96);
        } catch {
            return (false, 0);
        }
    }

    function _claim(address o, int24 lo, int24 hi) internal returns (uint256 got) {
        uint256 b = emissions.balanceOf(o);
        vm.prank(o);
        gauge.getReward(o, 0, lo, hi, tokenList1(address(emissions)), o);
        got = emissions.balanceOf(o) - b;
    }

    function _scenario(bool moveDownFirst, bool claimEarly) internal returns (uint256 got, bool okAfter) {
        // bob: wide LP so the pool always has liquidity
        mintDirect(bob, bob, 0, WLO, WHI, 1e21);
        uint256 p = currentPeriod();
        notifyEmissions(1000e18);
        if (moveDownFirst) {
            vm.prank(carol);
            router.swapToLowerSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(-3000), carol);
        }
        // alice: narrow LP [-600, 600], alone on these ticks
        mintDirect(alice, alice, 0, -600, 600, 1e21);
        vm.warp(block.timestamp + 1 hours);
        if (moveDownFirst) {
            vm.prank(carol);
            router.swapToHigherSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(69), carol);
        }
        vm.warp(block.timestamp + 2 days);
        // alice exits fully (ticks -600/600 are cleared)
        vm.startPrank(alice);
        pool.burn(0, -600, 600, 1e21);
        pool.collect(alice, 0, -600, 600, type(uint128).max, type(uint128).max);
        vm.stopPrank();
        if (claimEarly) got = _claim(alice, -600, 600); // right after exit, while the price is still in range
        // ordinary trading moves the price above alice's old range before the week ends
        vm.prank(carol);
        router.swapToHigherSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(3000), carol);
        (bool okDuring, uint256 sDuring) = _secs(p, alice, -600, 600);
        console2.log("during period: ok / alice seconds", okDuring, sDuring);
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e15); // closes period p (lastTick = 3000)
        uint256 sAfter;
        (okAfter, sAfter) = _secs(p, alice, -600, 600);
        console2.log("after period: ok / alice seconds", okAfter, sAfter);
        if (!claimEarly) got = _claim(alice, -600, 600);
        console2.log("alice reward", got);
    }

    function test_burnInRange_mintInRange_claimLate() public {
        (uint256 got, bool ok) = _scenario(false, false);
        console2.log("ok", ok, "got", got);
    }

    function test_burnInRange_mintOutOfRange_claimLate() public {
        (uint256 got, bool ok) = _scenario(true, false);
        assertFalse(ok, "positionPeriodSecondsInRange reverts after the period closes");
        assertEq(got, 0, "alice gets nothing for 2 days of in-range liquidity");
    }

    /// Same through the NFP: an NFT holder who withdraws all liquidity mid-week and claims after the week ends.
    /// Honest expectation: about half of 2 days / 7 days of 1000 (bob has equal liquidity) = ~142.86.
    function test_nfp_fullWithdraw_rewardLost() public {
        mintDirect(bob, bob, 0, WLO, WHI, 1e21);
        notifyEmissions(1000e18);
        vm.prank(carol);
        router.swapToLowerSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(-3000), carol);
        (uint256 id, uint128 liq) = mintNfp(alice, -600, 600, 1e20, 1e20); // out of range (below), token0 only
        vm.warp(block.timestamp + 1 hours);
        vm.prank(carol);
        router.swapToHigherSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(69), carol);
        vm.warp(block.timestamp + 2 days);
        vm.startPrank(alice);
        nfp.decreaseLiquidity(INfp.DecreaseLiquidityParams(id, liq, 0, 0, block.timestamp));
        nfp.collect(INfp.CollectParams(id, alice, type(uint128).max, type(uint128).max));
        vm.stopPrank();
        uint256 earnedInRange = gauge.earned(address(emissions), id);
        console2.log("earned() right after exit (price in range)", earnedInRange);
        vm.prank(carol);
        router.swapToHigherSqrtPrice(address(pool), TickMath.getSqrtRatioAtTick(3000), carol);
        console2.log("earned() after price moves above range", gauge.earned(address(emissions), id));
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e15);
        uint256 b = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getReward(id, tokenList1(address(emissions)));
        uint256 got = emissions.balanceOf(alice) - b;
        console2.log("alice NFP reward claimed after week", got);
        assertGt(earnedInRange, 100e18, "reward was earned");
        assertEq(got, 0, "reward lost");
    }

    function test_burnInRange_mintOutOfRange_claimEarly() public {
        (uint256 got,) = _scenario(true, true);
        assertGt(got, 0, "claiming before the period ends works");
    }
}
