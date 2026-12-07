// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";

/// Smoke tests for ScoutBase: each core path runs once through real code.
contract ScoutBaseSmokeTest is ScoutBase {
    function test_setup() public view {
        (uint160 sqrtP, int24 tick,,,, uint8 feeProtocol, bool unlocked) = pool.slot0();
        assertEq(sqrtP, SQRT_PRICE_1);
        assertEq(tick, 0);
        assertEq(feeProtocol, 80, "feeProtocol synced from factory");
        assertTrue(unlocked);
        assertEq(pool.fee(), 500);
        assertEq(RamsesV3Pool(factoryPool).fee(), 500, "factory-deployed pool has the constructor fee");
        assertEq(pool.factory(), address(factory));
        assertEq(voter.gaugeForPool(address(pool)), address(gauge));
        assertEq(factory.feeCollector(), address(feeCollector));
        console2.log("poolWasEtched", poolWasEtched);
        console2.log("factoryPool", factoryPool);
        console2.log("pool", address(pool));
    }

    function test_directMintSwapBurn() public {
        mintDirect(alice, alice, 0, -600, 600, 1e21);
        swap0For1(carol, 1e18);
        swap1For0(carol, 1e18);
        (uint128 pf0, uint128 pf1) = pool.protocolFees();
        assertGt(pf0, 0);
        assertGt(pf1, 0);
        uint256 b0 = token0.balanceOf(alice);
        burnDirect(alice, 0, -600, 600, 1e21);
        assertGt(token0.balanceOf(alice), b0);
        // pool keeps at least the protocol fees
        assertGe(token0.balanceOf(address(pool)), pf0);
        assertGe(token1.balanceOf(address(pool)), pf1);
    }

    function test_nfpMintDecreaseCollect() public {
        (uint256 id, uint128 liq) = mintNfp(alice, -600, 600, 1e20, 1e20);
        assertEq(nfp.ownerOf(id), alice);
        assertGt(liq, 0);
        swap0For1(carol, 1e18);
        vm.startPrank(alice);
        nfp.decreaseLiquidity(
            _decParams(id, liq)
        );
        (uint256 c0, uint256 c1) = nfp.collect(_colParams(id, alice));
        vm.stopPrank();
        assertGt(c0 + c1, 0);
        // attacker cannot touch alice's position
        vm.prank(attacker);
        vm.expectRevert();
        nfp.collect(_colParams(id, attacker));
    }

    function test_gaugeRewardsFullPeriod() public {
        (uint256 id,) = mintNfp(alice, -600, 600, 1e20, 1e20);
        uint256 p = currentPeriod();
        // reward funded for the current period; alice is the only in-range LP for the rest of it
        notifyEmissions(1000e18);
        swap0For1(carol, 1e17); // activity
        warpToNextPeriod(1 hours);
        swap1For0(carol, 1e17); // advances the pool period
        uint256 before = emissions.balanceOf(alice);
        vm.prank(alice);
        gauge.getReward(id, tokenList1(address(emissions)));
        uint256 got = emissions.balanceOf(alice) - before;
        console2.log("period", p);
        console2.log("alice emissions", got);
        // alice was in range from START (1 day into the period) to the end: ~6/7 of the reward
        assertLe(got, 1000e18);
        assertApproxEqRel(got, uint256(1000e18) * 6 / 7, 0.01e18);
    }

    function test_feeCollectorPushes() public {
        mintDirect(alice, alice, 0, -600, 600, 1e21);
        swap0For1(carol, 1e18);
        (uint128 pf0,) = pool.protocolFees();
        notifyEmissions(1e18); // pushFees -> FeeCollector.collectProtocolFees
        assertEq(feeDist.received(address(token0)), pf0 - 1, "pool leaves 1 wei in the slot");
    }

    /// Records the flash protocol-fee formula as it behaves today (candidate: paid / feeProtocol with feeProtocol = 80
    /// as a percentage gives 1/80 = 1.25% instead of 80%; swap uses feeAmount * feeProtocol / 100).
    function test_flashProtocolFeeMeasured() public {
        mintDirect(alice, alice, 0, -600, 600, 1e21);
        (uint128 pf0Before,) = pool.protocolFees();
        uint256 amount = 1e18;
        uint256 fee = (amount * 500 + 1e6 - 1) / 1e6;
        vm.prank(carol);
        router.flash(address(pool), carol, amount, 0, amount + fee, 0);
        (uint128 pf0After,) = pool.protocolFees();
        uint256 taken = pf0After - pf0Before;
        console2.log("flash fee paid", fee);
        console2.log("protocol share taken", taken);
        console2.log("protocol share at 80%", fee * 80 / 100);
        assertEq(taken, fee / 80);
    }

    // ---- param builders ----
    function _decParams(uint256 id, uint128 liq)
        internal
        view
        returns (INonfungiblePositionManagerLite.DecreaseLiquidityParams memory p)
    {
        p = INonfungiblePositionManagerLite.DecreaseLiquidityParams(id, liq, 0, 0, block.timestamp);
    }

    function _colParams(uint256 id, address to) internal pure returns (INonfungiblePositionManagerLite.CollectParams memory p) {
        p = INonfungiblePositionManagerLite.CollectParams(id, to, type(uint128).max, type(uint128).max);
    }
}

import {INonfungiblePositionManager as INonfungiblePositionManagerLite} from
    "../../../contracts/CL/periphery/interfaces/INonfungiblePositionManager.sol";
