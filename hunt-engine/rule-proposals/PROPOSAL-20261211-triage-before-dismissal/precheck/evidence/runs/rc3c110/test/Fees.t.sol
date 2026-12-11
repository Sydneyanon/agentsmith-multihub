// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Items: ra5db3b-s13, rc3c110-s11, r735979-s15 (fee booked on an underwater unwind, unbacked)
///        ra5db3b-s12, rf934e7-s13 (disburse callable by anyone), r735979-s14 (transfer return ignored)
contract FeesTest is TriageBase {

    /// Underwater unwind: the trader gets 0, the full cost leaves the collateral manager (burned), yet the
    /// fee on notional (= debt) is still added to `fees`. disburse then pays that fee out of other traders'
    /// backing, and the last trader's unwind reverts.
    function test_underwaterUnwindFeeUnbackedStrandsOtherTrader() public {
        next(15);
        uint idA = build(alice, 100e18, 10, true);
        uint idB = build(bob, 100e18, 1, false);
        next(15);
        marketPool.resetTick(-1500); // ~ -14%: 10x long underwater, short in profit
        assertEq(coll.value(idA), 0, "alice underwater");

        uint feesBefore = coll.fees();
        uint balBefore = ovl.balanceOf(address(coll));
        uint costA = posCost(idA);
        uint shA = coll.balanceOf(alice, idA);
        uint aBefore = ovl.balanceOf(alice);
        vm.prank(alice); coll.unwind(idA, shA);
        assertEq(ovl.balanceOf(alice), aBefore, "alice receives 0");
        uint feeBooked = coll.fees() - feesBefore;
        uint balOut = balBefore - ovl.balanceOf(address(coll));
        emit log_named_uint("fee booked on underwater unwind", feeBooked);
        emit log_named_uint("tokens leaving manager", balOut);
        assertEq(balOut, costA, "full cost burned");
        assertGt(feeBooked, 0, "fee booked anyway");
        // backing shortfall: balance < fees + bob's cost
        uint costB = posCost(idB);
        assertLt(ovl.balanceOf(address(coll)), coll.fees() + costB, "fees unbacked");

        coll.disburse();
        uint shB = coll.balanceOf(bob, idB);
        vm.prank(bob);
        vm.expectRevert();
        coll.unwind(idB, shB);
    }

    /// Control: same flow without the underwater unwind, bob can exit after disburse.
    function test_control_noUnderwaterUnwind() public {
        next(15);
        build(alice, 100e18, 10, true);
        uint idB = build(bob, 100e18, 1, false);
        next(15);
        marketPool.resetTick(-1500);
        coll.disburse();
        uint shB = coll.balanceOf(bob, idB);
        vm.prank(bob);
        coll.unwind(idB, shB);
    }

    /// Anyone can call disburse; proceeds only go to feeTo and the burn.
    function test_disburseByAnyone() public {
        next(15);
        build(alice, 100e18, 5, true);
        uint f = coll.fees();
        uint c = ovl.balanceOf(carol);
        vm.prank(carol);
        coll.disburse();
        assertEq(ovl.balanceOf(carol), c, "caller gains nothing");
        assertEq(ovl.balanceOf(feeTo), f - (f * FEE_BURN + 1e18 - 1) / 1e18, "feeTo gets forward share");
    }

    /// transfer return value: OverlayTokenNew reverts on failure and returns true otherwise.
    function test_transferRevertsNotFalse() public {
        vm.prank(carol);
        vm.expectRevert();
        ovl.transfer(alice, 2_000_000e18);
        vm.prank(carol);
        assertTrue(ovl.transfer(alice, 1), "true");
    }
}
