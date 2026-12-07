// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {Position} from "../../../contracts/CL/core/libraries/Position.sol";
import {FullMath} from "../../../contracts/CL/core/libraries/FullMath.sol";
import {PoolStorage, PositionInfo, PositionCheckpoint} from "../../../contracts/CL/core/libraries/PoolStorage.sol";

/// Halmos symbolic checks on the reward maths (internal library code compiled into this harness: no linking).
contract HalmosChecks is Test {
    bytes32 constant H = keccak256("pos");
    uint256 constant Q32 = 1 << 32;

    function _pos() internal view returns (PositionInfo storage p) {
        p = PoolStorage.getStorage().positions[H];
    }

    /// No deposit/withdraw sequence inside one period credits more seconds than liquidity x time in range:
    /// mint L at inside-value a, burn L at inside-value b (b >= a >= start): credit (= -debt) <= L*(b-a)/2^32.
    function check_debtNoInflation(uint128 L, uint160 start, uint160 a, uint160 b) public {
        vm.assume(L > 0 && L <= uint128(type(int128).max)); // pool passes liquidity through toInt128
        vm.assume(start <= a && a <= b && b < (uint160(1) << 158));
        PositionInfo storage p = _pos();
        uint256 period = 2800;
        p.periodRewardInfo[period].initialized = true;
        p.periodRewardInfo[period].secondsPerLiquidityPeriodStartX128 = int160(start);
        Position.update(p, int128(L), 0, 0, H, period, a);
        Position.update(p, -int128(L), 0, 0, H, period, b);
        int256 debt = p.periodRewardInfo[period].secondsDebtX96;
        // position liquidity is 0 now, so its seconds = -debt
        uint256 credit = debt < 0 ? uint256(-debt) : 0;
        uint256 honest = FullMath.mulDiv(L, uint256(b) - uint256(a), Q32);
        assert(credit <= honest);
    }

    /// Two-step deposit then full withdrawal: credit <= L1*(c-a) + L2*(c-b) (in X96 seconds).
    function check_debtTwoDeposits(uint64 L1, uint64 L2, uint64 a, uint64 b, uint64 c) public {
        vm.assume(L1 > 0 && L2 > 0);
        vm.assume(a <= b && b <= c);
        PositionInfo storage p = _pos();
        uint256 period = 2800;
        p.periodRewardInfo[period].initialized = true;
        Position.update(p, int128(uint128(L1)), 0, 0, H, period, a);
        Position.update(p, int128(uint128(L2)), 0, 0, H, period, b);
        Position.update(p, -int128(uint128(L1) + uint128(L2)), 0, 0, H, period, c);
        int256 debt = p.periodRewardInfo[period].secondsDebtX96;
        uint256 credit = debt < 0 ? uint256(-debt) : 0;
        uint256 honest = (uint256(L1) * (c - a) + uint256(L2) * (c - b)) / Q32;
        assert(credit <= honest);
    }

    // ---- getCheckpoint: returns the last checkpoint whose period <= query
    PositionCheckpoint[] internal cps;

    function check_getCheckpoint(uint8 n, uint64 p0, uint64 d1, uint64 d2, uint64 d3, uint64 q) public {
        vm.assume(n >= 1 && n <= 4);
        vm.assume(p0 > 0 && d1 > 0 && d2 > 0 && d3 > 0);
        uint256[4] memory ps;
        ps[0] = p0;
        ps[1] = uint256(p0) + d1;
        ps[2] = ps[1] + d2;
        ps[3] = ps[2] + d3;
        for (uint256 i; i < n; ++i) cps.push(PositionCheckpoint(ps[i], i + 1));
        (uint256 idx, uint256 per) = Position.getCheckpoint(cps, q);
        if (q < ps[0]) {
            assert(per == 0);
        } else {
            // expected: largest i < n with ps[i] <= q
            uint256 exp;
            for (uint256 i; i < n; ++i) if (ps[i] <= q) exp = i;
            assert(idx == exp);
            assert(per == ps[exp]);
        }
    }
}
