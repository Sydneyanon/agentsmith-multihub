// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Items: ra5db3b-s07, rf934e7-s03, rf934e7-s12, rc3c110-s08, rc3c110-s09, r735979-s04, r735979-s05,
///        r735979-s06, rf934e7-s07, rf934e7-s06, r735979-s07, r735979-s08, r735979-s09, rc3c110-s10(not triggered)
contract GovernanceTest is TriageBase {

    /// compoundingPeriod = 0 freezes update(); restoring it unfreezes (recoverable governance error).
    function test_zeroCompoundingPeriodFreezesButRecoverable() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        next(15);
        market.setPeriods(0);
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert();
        coll.unwind(id, sh);
        market.setPeriods(COMPOUND);
        vm.prank(alice);
        coll.unwind(id, sh);
    }

    /// setMarketInfo ignores MIN/MAX_MARGIN_MAINTENANCE; a raised MM applies to open positions.
    function test_setMarketInfoUnboundedAndRetroactive() public {
        coll.setMarketInfo(address(market), 0.99e18, 2e18, 1000);
        assertEq(coll.marginMaintenance(address(market)), 0.99e18, "MM above MAX accepted");
        coll.setMarketInfo(address(market), MM, REWARD, MAX_LEV);
        next(15);
        uint id = build(alice, 100e18, 5, true);
        next(15);
        vm.prank(carol);
        vm.expectRevert(bytes("OVLV1:!liquidatable"));
        coll.liquidate(id, carol);
        coll.setMarketInfo(address(market), 0.3e18, REWARD, MAX_LEV);
        vm.prank(carol);
        coll.liquidate(id, carol);
    }

    /// marginBurnRate has no setter.
    function test_noMarginBurnRateSetter() public {
        (bool ok,) = address(ms).call(abi.encodeWithSignature("setMarginBurnRate(uint256)", 0));
        assertTrue(!ok, "no setter");
        assertEq(ms.marginBurnRate(), MARGIN_BURN, "fixed");
    }

    /// feeTo = 0 makes disburse revert; setting it back recovers the fees.
    function test_feeToZeroDisburseRevertsRecoverable() public {
        next(15);
        build(alice, 100e18, 5, true);
        ms.adjustGlobalParams(uint16(1), uint16(1), address(0));
        vm.expectRevert();
        coll.disburse();
        ms.adjustGlobalParams(uint16(1), uint16(1), feeTo);
        uint f = coll.fees();
        coll.disburse();
        assertGt(ovl.balanceOf(feeTo), 0, "fees forwarded");
        assertLt(ovl.balanceOf(feeTo), f + 1, "<= fees");
    }

    /// feeBurnRate is read at disburse time: a change re-splits already accrued fees between burn and feeTo.
    function test_feeBurnRateReadAtDisburse() public {
        next(15);
        build(alice, 100e18, 5, true);
        uint f = coll.fees();
        ms.adjustGlobalParams(uint16(1), uint16(0), feeTo); // fee burn rate 0
        coll.disburse();
        assertEq(ovl.balanceOf(feeTo), f, "all accrued fees forwarded, none burned");
    }

    /// Unwind has no minimum-out; the fee read at execution changes the payout (only downwards here,
    /// since adjustGlobalParams takes uint16).
    function test_unwindFeeReadAtExecution() public {
        next(15);
        uint id1 = build(alice, 100e18, 5, true);
        uint id2 = build(bob, 100e18, 5, true);
        next(15);
        uint sh1 = coll.balanceOf(alice, id1);
        uint b1 = ovl.balanceOf(alice);
        vm.prank(alice); coll.unwind(id1, sh1);
        uint got1 = ovl.balanceOf(alice) - b1;
        ms.adjustGlobalParams(uint16(65535), uint16(0), feeTo);
        uint sh2 = coll.balanceOf(bob, id2);
        uint b2 = ovl.balanceOf(bob);
        vm.prank(bob); coll.unwind(id2, sh2);
        uint got2 = ovl.balanceOf(bob) - b2;
        emit log_named_uint("alice out", got1);
        emit log_named_uint("bob out (fee lowered)", got2);
        assertGt(got2, got1, "lower fee -> more out");
    }

    /// removeCollateral blocks unwind (exitData onlyCollateral) until addCollateral restores it.
    function test_removeCollateralPausesExitsRecoverable() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        next(15);
        market.removeCollateral(address(coll));
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert(bytes("OVLV1:!collateral"));
        coll.unwind(id, sh);
        market.addCollateral(address(coll));
        vm.prank(alice);
        coll.unwind(id, sh);
    }

    /// disableCollateral revokes the token roles: unwind and liquidate revert. enableCollateral cannot undo
    /// it (collateralActive never cleared), but the token admin can re-grant the roles directly.
    function test_disableCollateralBlocksExits() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        next(15);
        ms.disableCollateral(address(coll));
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert();
        coll.unwind(id, sh);
        vm.expectRevert(bytes("OVLV1:!disabled"));
        ms.enableCollateral(address(coll));
        // token admin (deployer) re-grants roles directly
        ovl.grantRole(ovl.MINTER_ROLE(), address(coll));
        ovl.grantRole(ovl.BURNER_ROLE(), address(coll));
        vm.prank(alice);
        coll.unwind(id, sh);
    }

    /// The MARKET role used by the `enabled` modifier is never granted, and the modifier is unused.
    function test_marketRoleNeverGranted() public {
        assertTrue(!ms.hasRole(keccak256("MARKET"), address(market)), "never granted");
        next(15);
        build(alice, 100e18, 5, true); // trading works regardless
    }
}
