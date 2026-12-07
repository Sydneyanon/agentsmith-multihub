// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {INonfungiblePositionManager} from "../../../contracts/CL/periphery/interfaces/INonfungiblePositionManager.sol";

/// H-A2 (found by the PeriodSecondsInvariant fuzz, run 3): Tick.clear deletes the tick's
/// periodSecondsPerLiquidityOutsideX128[period]. A position that fully exits mid-period keeps its
/// secondsPerLiquidityPeriodStartX128 recorded under the old "outside" values. If the price then ends the period on the
/// other side of the range, periodCumulativesInside returns a value ~+E while the stored start is ~-E (E =
/// endSecondsPerLiquidity of the previous period, ~2^158.7), and `int160(inside) - start` in
/// Position.positionPeriodSecondsInRange overflows (checked) -> revert. The gauge's staticcall fails, cachePeriodEarned
/// returns 0: the LP's earned period reward is never paid (stays stuck in the gauge).
contract ClearedTickOverflowTest is ScoutBase {
    uint256 P0;
    uint256 id;
    uint128 liq;

    function _toTick(int24 t) internal {
        uint160 target = TickMath.getSqrtRatioAtTick(t);
        (uint160 cur,,,,,,) = pool.slot0();
        if (target == cur) return;
        vm.prank(carol);
        if (target > cur) router.swapToHigherSqrtPrice(address(pool), target, carol);
        else router.swapToLowerSqrtPrice(address(pool), target, carol);
    }

    bool keepTicks;

    function _scenario(int24 endTick) internal returns (uint256 got) {
        P0 = currentPeriod();
        mintDirect(governor, governor, 0, -6000, 6000, 1e21); // background liquidity
        if (keepTicks) mintDirect(bob, bob, 0, -100, 600, 1e9); // dust keeps both ticks initialized (no clear)
        _toTick(705); // price moves above the future range after the period started (startTick 0)
        (id, liq) = mintNfp(alice, -100, 600, 0, 1e20); // range below price: only token1
        notifyEmissions(1000e18);
        _toTick(305); // price enters alice's range (crosses 600)
        vm.warp(block.timestamp + 2 days); // alice earns 2 days in range
        vm.prank(alice);
        nfp.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams(id, liq, 0, 0, block.timestamp));
        // ticks -100 and 600 had only alice: Tick.clear wipes their period-outside values for P0
        _toTick(endTick);
        warpToNextPeriod(1 hours);
        swap0For1(carol, 1e12); // closes P0

        (bool ok, bytes memory ret) = address(pool).staticcall(
            abi.encodeCall(pool.positionPeriodSecondsInRange, (P0, address(nfp), id, int24(-100), int24(600)))
        );
        console2.log("positionPeriodSecondsInRange ok", ok);
        if (ok) console2.log("alice secs in P0", abi.decode(ret, (uint256)) >> 96);

        uint256 b = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getPeriodReward(P0, tokenList1(address(emissions)), id, alice);
        got = emissions.balanceOf(alice) - b;
        console2.log("alice P0 reward", got);
    }

    /// control: price ends inside the old range -> alice is paid for her 2 days
    function test_control_priceEndsInRange() public {
        uint256 got = _scenario(305);
        assertGt(got, 0);
    }

    /// control 2: same path and end price, but a dust position keeps the ticks alive -> alice is paid
    function test_control_ticksNotCleared() public {
        keepTicks = true;
        uint256 got = _scenario(-305);
        assertGt(got, 0);
    }

    /// bug: price ends below the old range -> view reverts, alice gets nothing
    function test_priceEndsBelow_rewardLost() public {
        uint256 got = _scenario(-305);
        assertEq(got, 0, "earned reward lost");
        assertEq(gauge.periodEarned(P0, address(emissions), id), 0);
    }
}
