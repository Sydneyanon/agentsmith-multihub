// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./BaseA.sol";

/// A-06: disableCollateral revokes MINTER/BURNER from a collateral manager but never sets collateralActive = false,
/// so enableCollateral (which requires !collateralActive) can never restore them. Open positions in that manager
/// cannot be unwound or liquidated again, and the collateral they hold is stuck.
contract A06_CollateralReenable is BaseA {

    function setUp() public { deployDefault(); }

    function test_A06_disabledCollateralCanNeverBeReenabled() public {
        vm.prank(alice);
        uint id = collateral.build(address(market), 1_000e18, 1, true, 0);

        // governance pauses the manager (documented use of disableCollateral)
        mothership.disableCollateral(address(collateral));
        require(mothership.collateralActive(address(collateral)), "flag never cleared");

        // ... and cannot turn it back on
        vm.expectRevert(bytes("OVLV1:!disabled"));
        mothership.enableCollateral(address(collateral));

        // alice's collateral is locked: unwind needs the burner/minter role
        vm.warp(block.timestamp + 60);
        uint sh = collateral.balanceOf(alice, id);
        vm.prank(alice);
        vm.expectRevert(bytes("OVL:!burner"));
        collateral.unwind(id, sh);
    }
}
