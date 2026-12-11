// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";

/// claim C-07 (Low): VotingEscrow calls Voter.poke for any voted NFT after increase_amount,
/// deposit_for, increase_unlock_time, lockPermanent and merge. Voter.poke reverts "DW" during the
/// first NO_VOTING_WINDOW of every epoch, so all those lock operations (and RewardsDistributor.claim,
/// which uses deposit_for) revert for every voted lock in that window, although the README only
/// restricts vote/reset there.
contract C07_PokeWindowBlocksLockOps is BaseC {
    function test_C07_lockOpsRevertInFirstWindow() public {
        _deployCore(1);
        uint256 t0 = block.timestamp;
        uint256 aId = _lock(alice, 1_000e18, 4 * 365 days, false);
        vm.warp(t0 + NOVOTE + 1);
        _vote1(alice, aId, pools[0]);

        // next epoch, inside the first window
        vm.warp(t0 + WEEK + 10);
        black.transfer(bob, 10e18);
        vm.startPrank(bob);
        black.approve(address(ve), type(uint256).max);
        vm.expectRevert(bytes("DW"));
        ve.deposit_for(aId, 10e18);              // anyone topping up the lock (RewardsDistributor.claim path)
        vm.stopPrank();

        black.transfer(alice, 10e18);
        vm.startPrank(alice);
        vm.expectRevert(bytes("DW"));
        ve.increase_amount(aId, 10e18);
        vm.expectRevert(bytes("DW"));
        ve.lockPermanent(aId);
        vm.stopPrank();

        // same calls succeed once the window is over
        vm.warp(t0 + WEEK + NOVOTE + 1);
        vm.prank(alice);
        ve.increase_amount(aId, 10e18);
    }
}
