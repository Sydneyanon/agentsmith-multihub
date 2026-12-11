// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Items: rf934e7-s05, rc3c110-s02 (fresh position liquidatable at build with maxLeverage 100 / MM 6%)
///        ra5db3b-s09, rc3c110-s01 (liquidate underflows on pos.cost - value when value > cost)
contract LeverageTest is TriageBase {

    /// A 20x position (maxLeverage is 100) is liquidatable in its own build block; a third party
    /// liquidates it at once and the builder loses the whole collateral.
    function test_freshPositionLiquidatedInBuildBlock() public {
        next(15);
        uint aliceBefore = ovl.balanceOf(alice);
        uint id = build(alice, 100e18, 20, true);
        uint paid = aliceBefore - ovl.balanceOf(alice);
        uint cost = posCost(id);
        uint v = coll.value(id);
        emit log_named_uint("paid", paid);
        emit log_named_uint("cost", cost);
        emit log_named_uint("value at build", v);
        // same block, a third party liquidates
        uint carolBefore = ovl.balanceOf(carol);
        vm.prank(carol);
        coll.liquidate(id, carol);
        emit log_named_uint("carol reward", ovl.balanceOf(carol) - carolBefore);
        // alice cannot get anything back
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert(bytes("OVLV1:liquidated"));
        coll.unwind(id, sh);
        assertEq(ovl.balanceOf(alice), aliceBefore - paid, "alice lost all she paid");
        assertGt(paid, 99e18, "paid ~100");
    }

    /// With MM * leverage > 1, a position in profit (value > cost) is liquidatable but liquidate()
    /// reverts with an arithmetic underflow on pos.cost - value.
    function test_liquidateUnderflowsWhenValueAboveCost() public {
        next(15);
        uint id = build(alice, 100e18, 20, true);
        next(15);
        marketPool.resetTick(150); // +1.5% on both TWAPs
        uint cost = posCost(id);
        uint v = coll.value(id);
        emit log_named_uint("cost", cost);
        emit log_named_uint("value", v);
        assertGt(v, cost, "value > cost");
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        coll.liquidate(id, carol);
        // the owner can still unwind at a profit
        uint sh = coll.balanceOf(alice, id);
        uint b = ovl.balanceOf(alice);
        vm.prank(alice);
        coll.unwind(id, sh);
        assertGt(ovl.balanceOf(alice) - b, cost, "owner exits with profit");
        // and once value drops below cost, liquidation works again (separate position)
    }

    function test_liquidateWorksOnceValueBelowCost() public {
        next(15);
        uint id = build(alice, 100e18, 20, true);
        next(15);
        marketPool.resetTick(150);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        coll.liquidate(id, carol);
        next(15);
        marketPool.resetTick(60);
        assertLt(coll.value(id), posCost(id), "value < cost");
        vm.prank(carol);
        coll.liquidate(id, carol);
    }
}
