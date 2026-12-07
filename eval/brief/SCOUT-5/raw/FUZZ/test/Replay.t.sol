// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {Handler} from "./Handler.sol";
import {console2} from "forge-std/console2.sol";

/// Replays the shrunk failing sequence of InvariantsSentinelTest.invariant_periodSecondsExact (run 3) with logging.
contract ReplaySentinelTest is ScoutBase {
    Handler internal h;
    int24 constant SLO = -887270;
    int24 constant SHI = 887270;

    function setUp() public override {
        super.setUp();
        address[] memory a = new address[](3);
        a[0] = alice;
        a[1] = bob;
        a[2] = attacker;
        h = new Handler(pool, router, nfp, gauge, a, distributor, carol, address(emissions), true);
        mintDirect(governor, governor, 7, SLO, SHI, 1e18);
    }

    function _dump(string memory tag) internal view {
        console2.log("----", tag);
        console2.log("time", block.timestamp, "lastPeriod", pool.lastPeriod());
        console2.log("tick", currentTick());
        uint256 n = h.positionsLength();
        for (uint256 p = h.firstPeriod(); p <= pool.lastPeriod(); ++p) {
            uint256 sum = pool.positionPeriodSecondsInRange(p, governor, 7, SLO, SHI);
            console2.log("period", p, "sentinel s", sum >> 96);
            for (uint256 i; i < n; ++i) {
                Handler.Pos memory q = h.getPos(i);
                (uint128 liq,,,,) = pool.positions(keccak256(abi.encodePacked(q.owner, q.index, q.lo, q.hi)));
                uint256 s;
                try pool.positionPeriodSecondsInRange(p, q.owner, q.index, q.lo, q.hi) returns (uint256 x) {
                    s = x;
                } catch {
                    console2.log("  revert pos", i);
                }
                console2.log("  pos", i, uint256(int256(q.lo) + 1_000_000), uint256(int256(q.hi) + 1_000_000));
                console2.log("     liq / seconds", liq, s >> 96);
                sum += s;
            }
            console2.log("  SUM seconds", sum >> 96);
        }
    }

    function test_replay() public {
        h.mintDirect(11520806214931319268, 723640538086957063384943095209672883539327081222624498749553130554986667331, 120646049, 471184);
        h.warp(10552);
        try h.mintDirect(3, 7370139047902178091061843559541319339, 7900441470854545462877696365029329703838494227172829654946263094575945140, 0) {} catch {console2.log("rev3");}
        try h.mintDirect(100000000000000, 4180601000, 86400, 12192) {} catch {console2.log("rev4");}
        try h.swap(true, 6709) {} catch {console2.log("rev5");}
        try h.mintDirect(6475, 354, 13775, 9287) {} catch {console2.log("rev6");}
        try h.mintDirect(1, 48293700171348715817322683861397702736694602647212051372886196828, 1075298785833549846936228, 1097480165836862005478477) {} catch {console2.log("rev7");}
        _dump("after mints");
        h.warp(1000000000000000);
        try h.swap(false, 200) {} catch {console2.log("rev9");}
        h.warp(77251346900877071945396401423);
        h.warp(2415108632821459847676848907655674053382646);
        _dump("before burn");
        try h.burnDirect(18768, 6) {} catch {console2.log("rev12");}
        _dump("after burn");
        try h.swap(false, 80) {} catch {console2.log("rev13");}
        h.warp(22);
        _dump("end");
        Handler.Pos memory q = h.getPos(3);
        pool.positionPeriodSecondsInRange(2800, q.owner, q.index, q.lo, q.hi); // expected to revert: show the trace
    }
}
