// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./BaseA.sol";

/// A-04: liquidate() zeroes oiShares and debt but leaves pos.cost and the holders' ERC1155 shares. If the position was
/// built in the current price point, getCurrentBlockPositionId() hands the same id to the next build in that block.
/// The liquidated holder's old shares then claim part of the new trader's position, and the new trader can no longer
/// burn all of his shares.
contract A04_LiquidatedIdReuse is BaseA {

    function setUp() public {
        // micro TWAP 5% above macro (ordinary divergence); maintenance margin 15%, max leverage 5 (MM * maxLev < 1)
        deploy(0, -500, 0.0015e18, 0.15e18, 5, 0);
    }

    function test_A04_liquidatedSharesClaimNextBuildersPosition() public {
        // alice builds 100 OVL x5 long; the bid/ask frame makes it liquidatable at once
        vm.prank(alice);
        uint idA = collateral.build(address(market), 100e18, 5, true, 0);
        uint sharesA = collateral.balanceOf(alice, idA);

        // carol liquidates it in the same block
        vm.prank(carol);
        collateral.liquidate(idA, carol);

        // alice's position is dead: unwinding it reverts
        vm.prank(alice);
        vm.expectRevert(bytes("OVLV1:liquidated"));
        collateral.unwind(idA, sharesA);

        // bob builds 2000 OVL x5 long in the same block -> he is given the liquidated id
        vm.prank(bob);
        uint idB = collateral.build(address(market), 2_000e18, 5, true, 0);
        require(idB == idA, "id reused");
        uint sharesB = collateral.balanceOf(bob, idB);

        // alice's liquidated shares now pay out of bob's position
        uint a0 = ovl.balanceOf(alice);
        vm.prank(alice);
        collateral.unwind(idA, sharesA);
        require(ovl.balanceOf(alice) > a0 + 30e18, "liquidated holder was paid again");

        // bob cannot unwind the shares he was minted
        vm.warp(block.timestamp + 60);
        vm.prank(bob);
        vm.expectRevert();
        collateral.unwind(idB, sharesB);
    }
}
