// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./BaseA.sol";

/// A-02: unwind books the trading fee into `fees` but never keeps the tokens (they are burned, or never minted),
/// so the collateral manager's OVL balance falls short of what it owes. disburse() then pays fees out of other
/// traders' collateral and the last trader to unwind cannot be paid.
contract A02_UnwindFeeUnbacked is BaseA {

    function setUp() public { deployDefault(); }

    function test_A02_unwindFeeLeavesCollateralInsolvent() public {
        // alice builds and unwinds; no price move
        vm.prank(alice);
        uint id = collateral.build(address(market), 1_000e18, 1, true, 0);
        vm.warp(block.timestamp + 60);
        uint sh = collateral.balanceOf(alice, id);
        vm.prank(alice);
        collateral.unwind(id, sh);

        // no positions left: everything the manager owes is `fees` (+ liquidations = 0)
        uint owed = collateral.fees() + collateral.liquidations();
        uint held = ovl.balanceOf(address(collateral));
        require(held < owed, "expected shortfall");
        // shortfall is exactly the unwind fee
        // disburse cannot pay what is booked
        vm.expectRevert();
        collateral.disburse();
    }

    function test_A02_lastUnwinderCannotExit() public {
        // bob builds first and stays open
        vm.prank(bob);
        uint idB = collateral.build(address(market), 1_000e18, 1, true, 0);
        vm.warp(block.timestamp + 60);
        // alice opens and closes in another block
        vm.prank(alice);
        uint idA = collateral.build(address(market), 1_000e18, 1, true, 0);
        vm.warp(block.timestamp + 60);
        uint shA = collateral.balanceOf(alice, idA);
        vm.prank(alice);
        collateral.unwind(idA, shA);
        // anyone pays out the booked fees, taken from bob's backing collateral
        collateral.disburse();
        // bob, last in line, cannot unwind his position at all
        uint shB = collateral.balanceOf(bob, idB);
        vm.prank(bob);
        vm.expectRevert();
        collateral.unwind(idB, shB);
    }
}
