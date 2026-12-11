// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Item: rf934e7-s02 (setSpread reprices the stored entry of every open position)
contract SpreadTest is TriageBase {

    uint id; uint pp; uint debt; uint cost; uint askEntryOld; uint mmReq;

    function _open() internal {
        next(15);
        id = build(alice, 100e18, 10, true);
        (,,, pp,, debt, cost) = coll.positions(id);
        (, askEntryOld,) = market.readPricePoint(pp);
        mmReq = (cost + debt) * MM / 1e18;
    }

    function _valueIfEntryKept() internal view returns (uint) {
        (uint bidNow,,) = market.pricePointCurrent();
        uint pf = bidNow * 1e18 / askEntryOld;
        return market.oiLong() * pf / 1e18 - debt;
    }

    function test_spreadChangeRepricesEntryAndLiquidates() public {
        _open();
        next(15);
        uint v0 = coll.value(id);
        assertGt(v0, mmReq, "healthy before");

        market.setSpread(SPREAD * 4);

        (, uint askEntryNew,) = market.readPricePoint(pp);
        assertGt(askEntryNew, askEntryOld, "stored entry ask moved");

        uint vKept = _valueIfEntryKept();
        uint v1 = coll.value(id);
        emit log_named_uint("value before", v0);
        emit log_named_uint("value after (retroactive)", v1);
        emit log_named_uint("value after if entry kept", vKept);
        emit log_named_uint("maintenance", mmReq);
        assertGt(vKept, mmReq, "not liquidatable if entry price were kept");
        assertLt(v1, mmReq, "liquidatable because entry repriced");

        uint b = ovl.balanceOf(alice);
        vm.prank(carol);
        coll.liquidate(id, carol);
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert(bytes("OVLV1:liquidated"));
        coll.unwind(id, sh);
        assertEq(ovl.balanceOf(alice), b, "alice receives nothing");
    }

    /// The reverse: lowering the spread raises every open position's value (paid by minting).
    function test_spreadCutGivesWindfall() public {
        _open();
        next(15);
        uint v0 = coll.value(id);
        market.setSpread(0);
        uint v1 = coll.value(id);
        emit log_named_uint("value before", v0);
        emit log_named_uint("value after cut", v1);
        assertGt(v1, v0, "windfall");
    }
}
