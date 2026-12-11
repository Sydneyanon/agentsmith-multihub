// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Items: r735979-s01, r735979-d04 (binarySearch underflow), r735979-s02, rf934e7-s08 (ring of 60 drops history)
contract RingTest is TriageBase {

    uint constant MICRO = 43200;     // 12 h accumulator
    uint constant MACRO = 2592000;   // 30 d window, ratio 60

    function _probe() internal view returns (bool ok) {
        try market.oiCap{gas: 8_000_000}() returns (uint) { ok = true; } catch { ok = false; }
    }

    /// brrrrd windows 30 d / 12 h with one quiet half-day: getBrrrrd reverts, freezing build/unwind/liquidate.
    function test_brrrrdRingUnderflowFreezesMarket() public {
        market.setComptrollerParams(LAMBDA, STATIC_CAP, BRRRR_EXPECTED, MACRO, MICRO);
        next(15);
        uint id = build(bob, 100e18, 2, true);
        uint frozenAt;
        uint cyc;
        bool quiet;
        for (uint i = 0; i < 200 && frozenAt == 0; i++) {
            uint f = market.brrrrdFiling(); if (f < block.timestamp) f = block.timestamp;
            // one quiet day and a half (3 periods), right before the roll that writes cycloid 0
            if (!quiet && i > 62 && market.brrrrdCycloid() == 59) { quiet = true; vm.warp(f + 3 * MICRO + 1); }
            else vm.warp(f + 1);
            vm.roll(block.number + 1);
            vm.prank(alice);
            try coll.build(address(market), 1e18, 1, true, 0) returns (uint) {} catch {
                frozenAt = block.timestamp; cyc = market.brrrrdCycloid(); break;
            }
            if (i < 62) continue; // past the first full wrap (time-0 roller gone)
            uint t = block.timestamp;
            for (uint k = 1; k < 12; k++) {
                vm.warp(t + k * 3600);
                if (!_probe()) { frozenAt = block.timestamp; cyc = market.brrrrdCycloid(); break; }
            }
            if (frozenAt == 0) vm.warp(t);
        }
        emit log_named_uint("frozen at", frozenAt);
        emit log_named_uint("cycloid", cyc);
        assertGt(frozenAt, 0, "freeze found");
        // all exits revert while frozen
        vm.roll(block.number + 1);
        uint sh = coll.balanceOf(bob, id);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        coll.unwind(id, sh);
        // how long does it last
        uint dur;
        for (uint h = 1; h < 240; h++) {
            vm.warp(frozenAt + h * 600);
            if (_probe()) { dur = h * 600; break; }
        }
        assertGt(dur, 0, "unfreezes eventually");
        emit log_named_uint("freeze lasts up to (s)", dur);
        vm.roll(block.number + 1);
        vm.prank(bob);
        coll.unwind(id, sh);
    }

    /// Dense activity with ratio 60: the oldest roller is newer than the window start; printing older
    /// than the ring is dropped from getBrrrrd (under-count), no revert.
    function test_brrrrdRingDropsHistory() public {
        market.setComptrollerParams(LAMBDA, STATIC_CAP, BRRRR_EXPECTED, MACRO, MICRO);
        next(15);
        for (uint i = 0; i < 70; i++) {
            uint f = market.brrrrdFiling(); if (f < block.timestamp) f = block.timestamp;
            vm.warp(f + 1);
            vm.roll(block.number + 1);
            build(alice, 1e18, 1, true);
        }
        uint cyc = market.brrrrdCycloid();
        (uint oldestT,,) = market.brrrrdRollers((cyc + 1) % 60);
        emit log_named_uint("window start", block.timestamp - MACRO);
        emit log_named_uint("oldest roller", oldestT);
        assertGt(oldestT, block.timestamp - MACRO, "ring shorter than window");
        assertTrue(_probe(), "no revert");
    }
}
