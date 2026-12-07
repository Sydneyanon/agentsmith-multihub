// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {console2} from "forge-std/console2.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TestRamsesV3Callee} from "../../../contracts/CL/core/test/TestRamsesV3Callee.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";

/// P8: for every finished period p, sum over all positions of positionPeriodSecondsInRange(p) <= 1 week * 2^96.
/// The handler ALWAYS advances the pool period on warp (the idle-week bug H-A1 is excluded on purpose), so any
/// violation here is a different root cause.
contract PSHandler is Test {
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
        (uint128 liq,,,,) = pool.positions(keccak256(abi.encodePacked(q.owner, q.index, q.lo, q.hi)));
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
        vm.warp(block.timestamp + secs);
        pool._advancePeriod();
    }
}

contract PeriodSecondsInvariantTest is ScoutBase {
    PSHandler handler;

    function setUp() public override {
        super.setUp();
        handler = new PSHandler(pool, router, [alice, bob, attacker], carol);
        address[4] memory us = [alice, bob, attacker, carol];
        for (uint256 i; i < 4; ++i) {
            vm.prank(us[i]);
            token0.approve(address(router), type(uint256).max);
        }
        // seed liquidity so swaps do not run off
        mintDirect(governor, governor, 0, -6000, 6000, 1e21);
        targetContract(address(handler));
    }

    /// forge-config: default.invariant.runs = 200
    /// forge-config: default.invariant.depth = 60
    /// forge-config: default.invariant.fail-on-revert = false
    function invariant_periodSecondsBounded() public view {
        uint256 last = pool.lastPeriod();
        uint256 n = handler.positionsLength();
        for (uint256 p = handler.startPeriod(); p < last; ++p) {
            uint256 sum = pool.positionPeriodSecondsInRange(p, governor, 0, -6000, 6000);
            for (uint256 i; i < n; ++i) {
                (address o, uint256 idx, int24 lo, int24 hi) = handler.positions(i);
                // H-A2 (cleared-tick overflow revert) is already proven; skip reverting positions here
                try pool.positionPeriodSecondsInRange(p, o, idx, lo, hi) returns (uint256 s) {
                    sum += s;
                } catch {}
            }
            assertLe(sum, (uint256(1 weeks) << 96) + (uint256(1) << 96), "period over-credited");
        }
    }
}
