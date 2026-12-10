// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {computeFee, amountBeforeFee} from "../../../src/math/fee.sol";
import {SqrtRatio, toSqrtRatio, MAX_FIXED_VALUE_ROUND_UP} from "../../../src/types/sqrtRatio.sol";
import {nextValidTime, isTimeValid} from "../../../src/math/time.sol";
import {addLiquidityDelta} from "../../../src/math/liquidity.sol";
import {amount0Delta, amount1Delta} from "../../../src/math/delta.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";

/// Property checks backing the `sound:` notes for reviewer A's math areas (not claims).
contract ASoundTest is Test {
    function testFuzz_amountBeforeFeeCoversFee(uint128 afterFee, uint64 fee) public pure {
        fee = uint64(bound(fee, 0, type(uint64).max / 2));
        afterFee = uint128(bound(afterFee, 0, type(uint128).max >> 2));
        uint128 x = amountBeforeFee(afterFee, fee);
        assertGe(x - computeFee(x, fee), afterFee);
    }

    function testFuzz_toSqrtRatioRounding(uint256 v) public pure {
        v = bound(v, 1 << 64, MAX_FIXED_VALUE_ROUND_UP);
        assertGe(toSqrtRatio(v, true).toFixed(), v);
        assertLe(toSqrtRatio(v, false).toFixed(), v);
    }

    function testFuzz_nextValidTimeIsValidAndMinimal(uint32 nowSeed, uint32 gap) public pure {
        uint256 current = uint256(nowSeed) + 1;
        uint256 t = current + bound(gap, 0, type(uint32).max - 100000);
        uint256 n = nextValidTime(current, t);
        if (n != 0) {
            assertGt(n, t);
            assertTrue(isTimeValid(current, n));
        }
    }

    function testFuzz_addLiquidityDelta(uint128 l, int128 d) public {
        int256 r = int256(uint256(l)) + d;
        if (r < 0 || r > int256(uint256(type(uint128).max))) {
            vm.expectRevert();
            this.extAdd(l, d);
        } else {
            assertEq(this.extAdd(l, d), uint128(uint256(r)));
        }
    }

    function extAdd(uint128 l, int128 d) external pure returns (uint128) {
        return addLiquidityDelta(l, d);
    }

    function testFuzz_deltaRoundingDirection(int32 a, int32 b, uint128 liq) public pure {
        a = int32(bound(a, MIN_TICK, MAX_TICK));
        b = int32(bound(b, MIN_TICK, MAX_TICK));
        liq = uint128(bound(liq, 1, type(uint64).max >> 2));
        SqrtRatio sa = tickToSqrtRatio(a);
        SqrtRatio sb = tickToSqrtRatio(b);
        assertGe(amount0Delta(sa, sb, liq, true), amount0Delta(sa, sb, liq, false));
        assertLe(amount0Delta(sa, sb, liq, true) - amount0Delta(sa, sb, liq, false), 1);
        assertGe(amount1Delta(sa, sb, liq, true), amount1Delta(sa, sb, liq, false));
        assertLe(amount1Delta(sa, sb, liq, true) - amount1Delta(sa, sb, liq, false), 1);
    }
}
