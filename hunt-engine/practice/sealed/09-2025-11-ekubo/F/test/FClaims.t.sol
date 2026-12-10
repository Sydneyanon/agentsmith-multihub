// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {FBase} from "./FBase.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PositionId, createPositionId} from "../../../src/types/positionId.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {Locker} from "../../../src/types/locker.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {MEVCapturePoolState} from "../../../src/types/mevCapturePoolState.sol";
import {console2} from "forge-std/console2.sol";

contract FClaimsTest is FBase {
    using CoreLib for ICore;

    address honest = makeAddr("honestLP");
    address victim = makeAddr("swapper");
    address attacker = makeAddr("attacker");

    // ------------------------------------------------------------------------------------------------
    // F-01: MEVCapture's extra fee from a swap is only accumulated to LPs at the first interaction of a
    // LATER block, pro rata to whatever liquidity is in range at that moment. Liquidity added after the
    // swap (same block) collects the MEV fee earned by the LPs who actually took the trade.
    // ------------------------------------------------------------------------------------------------

    function _mevScenario(bool withAttacker)
        internal
        returns (uint256 honestFees1, uint256 attackerFees1, uint256 attackerProfit0, uint256 attackerProfit1, uint256 savedMevFee1)
    {
        PoolKey memory pk = mevPoolKey(100);
        fund(honest, 1e30);
        fund(victim, 1e30);
        fund(attacker, 1e30);

        positions.maybeInitializePool(pk, 0);

        vm.prank(honest);
        (uint256 honestId,,,) = positions.mintAndDeposit(pk, -200000, 200000, 1e24, 1e24, 0);

        // ---- block N: victim swaps token0 in (price goes down), MEVCapture charges the extra fee
        uint256 t = 1 << 20; // via_ir may cache block.timestamp inside one call frame, so track time explicitly
        vm.roll(2);
        vm.warp(t + 12);
        vm.prank(victim);
        router.swap(pk, false, int128(1e22), SqrtRatio.wrap(0), 0, type(int256).min);

        (uint128 s0, uint128 s1) = ICore(payable(address(core))).savedBalances(address(mev), token0, token1, PoolId_unwrap(pk));
        savedMevFee1 = s1; // fee is taken in the output token (token1)
        int32 tickAfter = ICore(payable(address(core))).poolState(pk.toPoolId()).tick();
        console2.log("saved MEV fee token0/token1:", s0, s1);
        console2.log("tick after swap:", tickAfter);

        uint256 a0Before = bal0(attacker);
        uint256 a1Before = bal1(attacker);
        uint256 attackerId;
        int32 lo = (tickAfter / 100) * 100 - 100;
        int32 hi = lo + 300;
        if (withAttacker) {
            // ---- still block N, AFTER the swap: attacker adds a narrow position around the current tick
            vm.prank(attacker);
            (attackerId,,,) = positions.mintAndDeposit(pk, lo, hi, 1e23, 1e23, 0);
        }

        // ---- block N+1: first interaction accumulates the saved MEV fee to in-range liquidity
        vm.roll(3);
        vm.warp(t + 24);
        if (withAttacker) {
            vm.startPrank(attacker);
            (, uint128 af1) = positions.collectFees(attackerId, pk, lo, hi);
            attackerFees1 = af1;
            // remove the liquidity again
            (, , uint128 liq) = _liquidity(pk, attackerId, lo, hi);
            positions.withdraw(attackerId, pk, lo, hi, liq);
            vm.stopPrank();
            attackerProfit0 = bal0(attacker) + 2 >= a0Before ? bal0(attacker) + 2 - a0Before : 0;
            attackerProfit1 = bal1(attacker) >= a1Before ? bal1(attacker) - a1Before : 0;
        } else {
            mev.accumulatePoolFees(pk);
        }

        vm.prank(honest);
        (, uint128 hf1) = positions.collectFees(honestId, pk, -200000, 200000);
        honestFees1 = hf1;
    }

    function PoolId_unwrap(PoolKey memory pk) internal pure returns (bytes32) {
        return PoolId.unwrap(pk.toPoolId()); // saved balances salt used by MEVCapture is the poolId
    }

    function _liquidity(PoolKey memory pk, uint256 id, int32 lo, int32 hi)
        internal
        view
        returns (uint128, uint128, uint128 liq)
    {
        PositionId pid = createPositionId(bytes24(uint192(id)), lo, hi);
        liq = ICore(payable(address(core))).poolPositions(pk.toPoolId(), address(positions), pid).liquidity;
    }

    function test_F01_mevFeeSnipedByLiquidityAddedAfterSwap() public {
        uint256 snap = vm.snapshotState();
        (uint256 honestControl,,,,) = _mevScenario(false);
        vm.revertToState(snap);
        (uint256 honestAttacked, uint256 attackerFees, uint256 p0, uint256 p1,) = _mevScenario(true);

        console2.log("honest LP token1 fees, no attacker:   ", honestControl);
        console2.log("honest LP token1 fees, with attacker: ", honestAttacked);
        console2.log("attacker token1 fees:                 ", attackerFees);
        console2.log("attacker net token0/token1 after exit:", p0, p1);

        // the attacker was not in range during the swap but takes the large majority of the MEV fee
        assertGt(attackerFees, honestControl * 8 / 10, "attacker takes >80% of the MEV fee");
        // the LP that provided the liquidity for the swap loses most of its MEV fee income
        assertLt(honestAttacked, honestControl / 5, "honest LP keeps <20% of its fee");
        // the attacker ends with more token1 than it started with
        assertGt(p1, 0, "attacker profit");
    }

    // ------------------------------------------------------------------------------------------------
    // F-02: decreasing a TWAMM order's sale rate to zero writes a 0 reward-rate snapshot without
    // paying out the proceeds already purchased; they can never be collected afterwards.
    // ------------------------------------------------------------------------------------------------

    function test_F02_fullCancelForfeitsPurchasedProceeds() public {
        PoolKey memory pk = twammPoolKey();
        fund(honest, 1e30);
        fund(victim, 1e30);

        positions.maybeInitializePool(pk, 0);
        vm.prank(honest);
        positions.mintAndDeposit(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);

        uint64 nowT = uint64(block.timestamp); // 2**20, a multiple of 4096
        OrderKey memory ok = OrderKey({
            token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, nowT, nowT + 4096)
        });

        // two identical orders: one owner collects first, the other cancels directly
        vm.startPrank(victim);
        (uint256 idA,) = orders.mintAndIncreaseSellAmount(ok, 1e21, type(uint112).max);
        (uint256 idB,) = orders.mintAndIncreaseSellAmount(ok, 1e21, type(uint112).max);
        vm.stopPrank();

        vm.warp(block.timestamp + 2048); // half way

        (uint112 rateA,,, uint128 purchasedA) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idA, ok);
        (uint112 rateB,,, uint128 purchasedB) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idB, ok);
        console2.log("purchased so far A/B:", purchasedA, purchasedB);
        assertGt(purchasedB, 1e20, "order B bought token1 already");

        // A: collect, then cancel
        vm.startPrank(victim);
        uint256 b1 = bal1(victim);
        orders.collectProceeds(idA, ok);
        orders.decreaseSaleRate(idA, ok, rateA);
        uint256 gotA = bal1(victim) - b1;

        // B: cancel (full refund of the unsold token0), then try to collect
        b1 = bal1(victim);
        orders.decreaseSaleRate(idB, ok, rateB);
        uint128 lateProceeds = orders.collectProceeds(idB, ok);
        uint256 gotB = bal1(victim) - b1;
        vm.stopPrank();

        console2.log("token1 received A (collect then cancel):", gotA);
        console2.log("token1 received B (cancel then collect):", gotB);
        assertEq(lateProceeds, 0, "proceeds are gone after a full cancel");
        assertEq(gotB, 0, "B receives nothing of what its order bought");
        assertGt(gotA, 1e20);

        // the forfeited token1 stays in TWAMM's saved balance with no owner
        (, uint128 saved1) = ICore(payable(address(core))).savedBalances(address(twamm), token0, token1, bytes32(0));
        console2.log("token1 left in TWAMM saved balance:", saved1);
        assertGe(saved1, purchasedB - 1);
    }

    // ------------------------------------------------------------------------------------------------
    // F-03 (Low, K07): MEVCapture.beforeUpdatePosition / beforeCollectFees have no onlyCore guard while
    // beforeInitializePool does. An outsider can call them directly (no locker, any pool key).
    // ------------------------------------------------------------------------------------------------

    function test_F03_mevHooksCallableByAnyone() public {
        PoolKey memory pk = mevPoolKey(100);
        positions.maybeInitializePool(pk, 0);
        vm.warp((1 << 20) + 100);

        vm.prank(attacker);
        mev.beforeUpdatePosition(Locker.wrap(bytes32(0)), pk, PositionId.wrap(bytes32(0)), 0);
        vm.prank(attacker);
        mev.beforeCollectFees(Locker.wrap(bytes32(0)), pk, PositionId.wrap(bytes32(0)));

        // sibling hook is guarded
        vm.prank(attacker);
        vm.expectRevert();
        mev.beforeInitializePool(attacker, pk, 0);

        // the outsider call updated MEVCapture's per-pool timestamp (lock + locked callback ran)
        bytes32 st = vm.load(address(mev), PoolId.unwrap(pk.toPoolId()));
        assertEq(uint32(uint256(st) >> 224), uint32((1 << 20) + 100));
    }
}

import {PoolId} from "../../../src/types/poolId.sol";
