// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TestRamsesV3Callee} from "../../../contracts/CL/core/test/TestRamsesV3Callee.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {Test} from "forge-std/Test.sol";

/// P9 differential: shadow-account each position's liquidity-weighted seconds in range (exact, because time only
/// passes in warp() while price and liquidity are constant) and compare with pool.positionPeriodSecondsInRange for
/// every finished period. Detects under- AND over-crediting. Idle weeks are excluded (warp always advances).
contract SSHandler is Test {
    RamsesV3Pool public pool;
    TestRamsesV3Callee public router;
    address[3] public lps;
    address public trader;

    struct Pos {
        address owner;
        uint256 index;
        int24 lo;
        int24 hi;
    }

    Pos[] public positions;
    mapping(bytes32 => bool) seen;
    mapping(uint256 => mapping(uint256 => uint256)) public shadow; // period => pos => secondsX96
    uint256 public startPeriod;
    int24[7] ticks = [int24(-600), -300, -100, 0, 100, 300, 600];

    constructor(RamsesV3Pool _pool, TestRamsesV3Callee _router, address[3] memory _lps, address _trader) {
        pool = _pool;
        router = _router;
        lps = _lps;
        trader = _trader;
        startPeriod = block.timestamp / 1 weeks;
    }

    function positionsLength() external view returns (uint256) {
        return positions.length;
    }

    function _range(uint256 a, uint256 b) internal view returns (int24 lo, int24 hi) {
        uint256 i = a % 7;
        uint256 j = b % 7;
        if (i == j) j = (j + 1) % 7;
        (lo, hi) = i < j ? (ticks[i], ticks[j]) : (ticks[j], ticks[i]);
    }

    function _liq(Pos memory q) internal view returns (uint128 l) {
        (l,,,,) = pool.positions(keccak256(abi.encodePacked(q.owner, q.index, q.lo, q.hi)));
    }

    function mint(uint256 who, uint256 idx, uint256 a, uint256 b, uint128 liq) external {
        address o = lps[who % 3];
        idx = idx % 2;
        (int24 lo, int24 hi) = _range(a, b);
        liq = uint128(bound(liq, 1e15, 1e21));
        vm.prank(o);
        router.mint(address(pool), o, idx, lo, hi, liq);
        bytes32 k = keccak256(abi.encode(o, idx, lo, hi));
        if (!seen[k]) {
            seen[k] = true;
            positions.push(Pos(o, idx, lo, hi));
        }
    }

    function burn(uint256 p, uint256 frac) external {
        if (positions.length == 0) return;
        Pos memory q = positions[p % positions.length];
        uint128 liq = _liq(q);
        if (liq == 0) return;
        uint128 amt = uint128(bound(frac, 1, 100)) * liq / 100;
        if (amt == 0) amt = liq;
        vm.prank(q.owner);
        pool.burn(q.index, q.lo, q.hi, amt);
    }

    function swap(bool zeroForOne, uint256 amt) external {
        amt = bound(amt, 1e15, 2e20);
        vm.prank(trader);
        if (zeroForOne) router.swapExact0For1(address(pool), amt, trader, TickMath.MIN_SQRT_RATIO + 1);
        else router.swapExact1For0(address(pool), amt, trader, TickMath.MAX_SQRT_RATIO - 1);
    }

    function warp(uint256 secs) external {
        secs = bound(secs, 1, 4 days);
        uint256 t = block.timestamp;
        uint256 p = t / 1 weeks;
        uint256 endP = (p + 1) * 1 weeks - 1; // oracle closes period p at (p+1)*W - 1
        if (t < endP && t + secs > endP) secs = endP - t;
        if (t == endP) p = p + 1; // the second after endP belongs to p+1
        (, int24 tick,,,,,) = pool.slot0();
        uint128 L = pool.liquidity();
        for (uint256 i; i < positions.length; ++i) {
            Pos memory q = positions[i];
            if (tick >= q.lo && tick < q.hi && L > 0) {
                shadow[p][i] += (uint256(_liq(q)) * secs << 96) / L;
            }
        }
        vm.warp(t + secs);
        pool._advancePeriod();
    }
}

contract ShadowSecondsInvariantTest is ScoutBase {
    SSHandler handler;

    function setUp() public override {
        super.setUp();
        handler = new SSHandler(pool, router, [alice, bob, attacker], carol);
        mintDirect(governor, governor, 0, -6000, 6000, 1e21);
        targetContract(address(handler));
    }

    /// forge-config: default.invariant.runs = 150
    /// forge-config: default.invariant.depth = 80
    /// forge-config: default.invariant.fail-on-revert = false
    function invariant_shadowMatches() public view {
        uint256 last = pool.lastPeriod();
        uint256 n = handler.positionsLength();
        for (uint256 p = handler.startPeriod(); p < last; ++p) {
            for (uint256 i; i < n; ++i) {
                (address o, uint256 idx, int24 lo, int24 hi) = handler.positions(i);
                uint256 s;
                try pool.positionPeriodSecondsInRange(p, o, idx, lo, hi) returns (uint256 v) {
                    s = v;
                } catch {
                    continue; // H-A2 already proven
                }
                uint256 sh = handler.shadow(p, i);
                uint256 tol = sh / 1000 + (uint256(2) << 96);
                if (s > sh) assertLe(s - sh, tol, "over-credited vs shadow");
                else assertLe(sh - s, tol, "under-credited vs shadow");
            }
        }
    }
}
