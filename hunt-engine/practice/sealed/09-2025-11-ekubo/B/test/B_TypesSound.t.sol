// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {Counts, createCounts} from "../../../src/types/counts.sol";
import {DropState} from "../../../src/types/dropState.sol";
import {OrderConfig, createOrderConfig} from "../../../src/types/orderConfig.sol";
import {OrderState, createOrderState} from "../../../src/types/orderState.sol";
import {PoolBalanceUpdate, createPoolBalanceUpdate} from "../../../src/types/poolBalanceUpdate.sol";
import {
    PoolConfig,
    createStableswapPoolConfig,
    createConcentratedPoolConfig,
    createFullRangePoolConfig
} from "../../../src/types/poolConfig.sol";
import {PoolState, createPoolState} from "../../../src/types/poolState.sol";
import {PositionId, createPositionId} from "../../../src/types/positionId.sol";
import {Snapshot, createSnapshot} from "../../../src/types/snapshot.sol";
import {Observation, createObservation} from "../../../src/types/observation.sol";
import {MEVCapturePoolState, createMEVCapturePoolState} from "../../../src/types/mevCapturePoolState.sol";
import {SwapParameters, createSwapParameters} from "../../../src/types/swapParameters.sol";
import {TickInfo, createTickInfo} from "../../../src/types/tickInfo.sol";
import {TimeInfo, createTimeInfo} from "../../../src/types/timeInfo.sol";
import {TwammPoolState, createTwammPoolState} from "../../../src/types/twammPoolState.sol";
import {Locker} from "../../../src/types/locker.sol";
import {
    SqrtRatio,
    toSqrtRatio,
    MIN_SQRT_RATIO,
    MAX_SQRT_RATIO,
    MAX_FIXED_VALUE_ROUND_UP
} from "../../../src/types/sqrtRatio.sol";
import {FeesPerLiquidity, feesPerLiquidityFromAmounts} from "../../../src/types/feesPerLiquidity.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {OrderId} from "../../../src/types/orderId.sol";

/// Checks of the packed types (reviewer B, areas S68-S92): round trips at extremes, boundaries and rounding.
contract B_TypesSound is Test {
    function testFuzz_counts(uint32 a, uint32 b, uint32 c, uint32 d) public pure {
        Counts x = createCounts(a, b, c, d);
        assertEq(x.index(), a);
        assertEq(x.count(), b);
        assertEq(x.capacity(), c);
        assertEq(x.lastTimestamp(), d);
    }

    function testFuzz_dropState(uint128 f, uint128 c) public pure {
        DropState s = DropState.wrap(0).setFunded(f).setClaimed(c);
        assertEq(s.funded(), f);
        assertEq(s.claimed(), c);
        s = s.setFunded(f ^ 1);
        assertEq(s.claimed(), c);
    }

    function testFuzz_orderConfig(uint64 fee, bool t1, uint64 s, uint64 e) public pure {
        OrderConfig x = createOrderConfig(fee, t1, s, e);
        assertEq(x.fee(), fee);
        assertEq(x.isToken1(), t1);
        assertEq(x.startTime(), s);
        assertEq(x.endTime(), e);
    }

    function testFuzz_orderState(uint32 t, uint112 r, uint112 a) public pure {
        (uint32 t2, uint112 r2, uint112 a2) = createOrderState(t, r, a).parse();
        assertEq(t2, t);
        assertEq(r2, r);
        assertEq(a2, a);
    }

    function testFuzz_poolBalanceUpdate(int128 a, int128 b) public pure {
        PoolBalanceUpdate u = createPoolBalanceUpdate(a, b);
        assertEq(u.delta0(), a);
        assertEq(u.delta1(), b);
    }

    function testFuzz_poolState(uint96 r, int32 t, uint128 l) public pure {
        (SqrtRatio r2, int32 t2, uint128 l2) = createPoolState(SqrtRatio.wrap(r), t, l).parse();
        assertEq(SqrtRatio.unwrap(r2), r);
        assertEq(t2, t);
        assertEq(l2, l);
    }

    function testFuzz_positionId(bytes24 s, int32 lo, int32 hi) public pure {
        PositionId p = createPositionId(s, lo, hi);
        assertEq(p.salt(), s);
        assertEq(p.tickLower(), lo);
        assertEq(p.tickUpper(), hi);
    }

    function testFuzz_snapshot(uint32 t, uint160 s, int64 c) public pure {
        Snapshot x = createSnapshot(t, s, c);
        assertEq(x.timestamp(), t);
        assertEq(x.secondsPerLiquidityCumulative(), s);
        assertEq(x.tickCumulative(), c);
        Observation o = createObservation(s, c);
        assertEq(o.secondsPerLiquidityCumulative(), s);
        assertEq(o.tickCumulative(), c);
        MEVCapturePoolState m = createMEVCapturePoolState(t, int32(c));
        assertEq(m.lastUpdateTime(), t);
        assertEq(m.tickLast(), int32(c));
    }

    function testFuzz_swapParameters(uint96 lim, int128 amt, bool t1, uint32 skip) public pure {
        skip = skip & 0x7fffffff;
        SwapParameters p = createSwapParameters(SqrtRatio.wrap(lim), amt, t1, skip);
        assertEq(SqrtRatio.unwrap(p.sqrtRatioLimit()), lim);
        assertEq(p.amount(), amt);
        assertEq(p.isToken1(), t1);
        assertEq(p.skipAhead(), skip);
        assertEq(p.isExactOut(), amt < 0);
        SwapParameters d = p.withDefaultSqrtRatioLimit();
        if (lim == 0) {
            assertTrue(d.sqrtRatioLimit() == ((amt < 0) != t1 ? MAX_SQRT_RATIO : MIN_SQRT_RATIO));
        } else {
            assertEq(SwapParameters.unwrap(d), SwapParameters.unwrap(p));
        }
    }

    function testFuzz_tickTimeTwamm(int128 d, uint128 n, uint32 k, int112 a, int112 b, uint112 r0, uint112 r1)
        public
        pure
    {
        (int128 d2, uint128 n2) = createTickInfo(d, n).parse();
        assertEq(d2, d);
        assertEq(n2, n);
        (uint32 k2, int112 a2, int112 b2) = createTimeInfo(k, a, b).parse();
        assertEq(k2, k);
        assertEq(a2, a);
        assertEq(b2, b);
        (uint32 k3, uint112 r02, uint112 r12) = createTwammPoolState(k, r0, r1).parse();
        assertEq(k3, k);
        assertEq(r02, r0);
        assertEq(r12, r1);
    }

    function test_realLastVirtualOrderExecutionTime_wrap() public {
        vm.warp((uint256(1) << 32) + 100);
        TwammPoolState s = createTwammPoolState(uint32(type(uint32).max - 50), 0, 0);
        assertEq(s.realLastVirtualOrderExecutionTime(), (uint256(1) << 32) - 51);
    }

    function test_locker() public pure {
        Locker l = Locker.wrap(bytes32((uint256(7 + 1) << 160) | uint160(address(0xBEEF))));
        (uint256 id, address a) = l.parse();
        assertEq(id, 7);
        assertEq(a, address(0xBEEF));
    }

    function testFuzz_stableswapRange(uint8 amp, int32 center) public pure {
        amp = uint8(bound(amp, 0, 26));
        center = int32(bound(center, MIN_TICK, MAX_TICK));
        PoolConfig c = createStableswapPoolConfig(1, amp, center, address(0));
        c.validate();
        int32 ct = c.stableswapCenterTick();
        assertEq(ct, (center / 16) * 16);
        (int32 lo, int32 hi) = c.stableswapActiveLiquidityTickRange();
        assertGe(lo, MIN_TICK);
        assertLe(hi, MAX_TICK);
        assertLt(lo, hi);
        int256 w = int256(uint256(uint32(MAX_TICK)) >> amp);
        int256 eLo = int256(ct) - w < int256(MIN_TICK) ? int256(MIN_TICK) : int256(ct) - w;
        int256 eHi = int256(ct) + w > int256(MAX_TICK) ? int256(MAX_TICK) : int256(ct) + w;
        assertEq(int256(lo), eLo);
        assertEq(int256(hi), eHi);
        assertTrue(c.isStableswap());
    }

    function test_fullRangeConfig() public pure {
        PoolConfig c = createFullRangePoolConfig(5, address(0x1234));
        assertTrue(c.isFullRange());
        assertTrue(c.isStableswap());
        (int32 lo, int32 hi) = c.stableswapActiveLiquidityTickRange();
        assertEq(lo, MIN_TICK);
        assertEq(hi, MAX_TICK);
        assertEq(c.extension(), address(0x1234));
        assertEq(c.fee(), 5);
    }

    function testFuzz_concentratedConfig(uint64 fee, uint32 spacing, address ext) public pure {
        spacing = uint32(bound(spacing, 1, 698605));
        PoolConfig c = createConcentratedPoolConfig(fee, spacing, ext);
        c.validate();
        assertTrue(c.isConcentrated());
        assertEq(c.concentratedTickSpacing(), spacing);
        assertEq(c.fee(), fee);
        assertEq(c.extension(), ext);
        uint256 numTicks = 1 + (uint256(uint32(MAX_TICK)) / spacing) * 2;
        assertEq(c.concentratedMaxLiquidityPerTick(), type(uint128).max / numTicks);
    }

    function testFuzz_toSqrtRatioRounding(uint256 x) public pure {
        x = bound(x, 1, MAX_FIXED_VALUE_ROUND_UP);
        SqrtRatio up = toSqrtRatio(x, true);
        SqrtRatio dn = toSqrtRatio(x, false);
        assertGe(up.toFixed(), x);
        assertLe(dn.toFixed(), x);
        assertTrue(SqrtRatio.unwrap(dn) <= SqrtRatio.unwrap(up));
    }

    function testFuzz_toSqrtRatioMonotone(uint256 x, uint256 y) public pure {
        x = bound(x, 1 << 64, type(uint192).max);
        y = bound(y, 1 << 64, type(uint192).max);
        if (x > y) (x, y) = (y, x);
        assertLe(SqrtRatio.unwrap(toSqrtRatio(x, false)), SqrtRatio.unwrap(toSqrtRatio(y, false)));
        assertEq(toSqrtRatio(x, false).toFixed() <= toSqrtRatio(y, false).toFixed(), true);
    }

    function test_sqrtRatioBounds() public pure {
        assertTrue(MIN_SQRT_RATIO.isValid());
        assertTrue(MAX_SQRT_RATIO.isValid());
        assertFalse(SqrtRatio.wrap(SqrtRatio.unwrap(MIN_SQRT_RATIO) - 1).isValid());
        assertFalse(SqrtRatio.wrap(SqrtRatio.unwrap(MAX_SQRT_RATIO) + 1).isValid());
        assertFalse(SqrtRatio.wrap(0).isValid());
    }

    function testFuzz_feesPerLiquidityFromAmounts(uint128 a0, uint128 a1, uint128 liq) public pure {
        liq = uint128(bound(liq, 1, type(uint128).max));
        FeesPerLiquidity memory f = feesPerLiquidityFromAmounts(a0, a1, liq);
        assertEq(f.value0, (uint256(a0) << 128) / liq);
        assertEq(f.value1, (uint256(a1) << 128) / liq);
    }

    /// liquidity 0 does not revert: division by zero yields 0 (only reachable if a caller passes 0)
    function test_feesPerLiquidityFromAmounts_zeroLiquidity() public pure {
        FeesPerLiquidity memory f = feesPerLiquidityFromAmounts(100, 100, 0);
        assertEq(f.value0, 0);
        assertEq(f.value1, 0);
    }

    /// seen B-S01: padding bytes / isToken1 byte are not canonical -> same economic order, different order id
    function test_seen_orderConfigNonCanonical() public pure {
        OrderConfig a = createOrderConfig(1, true, 256, 512);
        OrderConfig b = OrderConfig.wrap(OrderConfig.unwrap(a) | bytes32(uint256(1) << 130)); // padding byte set (bits 128-183)
        assertEq(b.fee(), a.fee());
        assertEq(b.isToken1(), a.isToken1());
        assertEq(b.startTime(), a.startTime());
        assertEq(b.endTime(), a.endTime());
        OrderKey memory ka = OrderKey(address(1), address(2), a);
        OrderKey memory kb = OrderKey(address(1), address(2), b);
        assertTrue(OrderId.unwrap(ka.toOrderId()) != OrderId.unwrap(kb.toOrderId()));
        assertEq(ka.sellToken(), kb.sellToken());
    }

    /// seen B-S05: toSqrtRatio(roundUp) wraps for inputs within 3 of 2^256 (callers never pass such values)
    function test_seen_toSqrtRatioWrap() public pure {
        SqrtRatio r = toSqrtRatio(type(uint256).max, true);
        assertEq(SqrtRatio.unwrap(r), 0);
    }

    /// seen B-S09: stableswap center tick is silently rounded toward zero to a multiple of 16
    function test_seen_centerTickRounding() public pure {
        PoolConfig c = createStableswapPoolConfig(1, 10, -15, address(0));
        assertEq(c.stableswapCenterTick(), 0);
        c = createStableswapPoolConfig(1, 10, 31, address(0));
        assertEq(c.stableswapCenterTick(), 16);
    }
}
