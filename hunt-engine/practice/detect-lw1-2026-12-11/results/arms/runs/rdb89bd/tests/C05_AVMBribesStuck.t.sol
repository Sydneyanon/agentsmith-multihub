// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {AutoVotingEscrow} from "contracts/AVM/AutoVotingEscrow.sol";

/// claim C-05: after enableAutoVoting the veNFT is owned by an AutoVotingEscrow instance, while
/// Bribe.getReward only redirects to the original owner when ownerOf == ve.avm() (the MANAGER).
/// The check never matches, so every bribe/fee reward earned by an auto-voted lock is transferred to
/// the AutoVotingEscrow contract, which has no function to move ERC20s: the rewards are lost.
contract C05_AVMBribesStuck is BaseC {
    function test_C05_autoVotedLockBribesSentToAVMContract() public {
        _deployCore(1);
        uint256 t0 = block.timestamp;
        uint256 id = _lock(alice, 1_000e18, 4 * 365 days, false);

        // alice opts in to auto voting
        vm.warp(t0 + NOVOTE + 1);
        vm.startPrank(alice);
        ve.approve(address(avmMgr), id);
        avmMgr.enableAutoVoting(id);
        vm.stopPrank();
        address avmEscrow = ve.ownerOf(id);
        assertTrue(avmEscrow != address(avmMgr), "NFT held by AutoVotingEscrow, not the manager");

        // a briber pays this epoch's bribe on pool 0
        Bribe ext = Bribe(gm.external_bribes(gauges[0]));
        tA.mint(bob, 1_000e18);
        vm.startPrank(bob);
        tA.approve(address(ext), type(uint256).max);
        ext.notifyRewardAmount(address(tA), 1_000e18);
        vm.stopPrank();

        // executor casts the AVM vote in the last window (documented flow)
        address[] memory p = new address[](1); p[0] = pools[0];
        uint256[] memory w = new uint256[](1); w[0] = 100;
        strat.set(p, w);
        vm.warp(t0 + WEEK - NOVOTE + 1);
        vm.roll(block.number + 100);
        avmMgr.performLockAction(0, 0, 1, true);
        assertGt(voter.votes(id, pools[0]), 0, "AVM voted");

        // next epoch: alice (original owner) claims her bribe through GaugeManager
        vm.warp(t0 + WEEK + NOVOTE + 1);
        uint256 earned = ext.earned(id, address(tA));
        assertEq(earned, 1_000e18, "alice's NFT earned the whole bribe");
        address[] memory bribes = new address[](1); bribes[0] = address(ext);
        address[][] memory toks = new address[][](1); toks[0] = new address[](1); toks[0][0] = address(tA);
        vm.prank(alice);
        gm.claimBribes(bribes, toks, id);

        assertEq(tA.balanceOf(alice), 0, "alice received nothing");
        assertEq(tA.balanceOf(avmEscrow), 1_000e18, "reward parked in AutoVotingEscrow");

        // leaving auto voting does not bring it back; the reward is marked claimed
        vm.prank(alice);
        avmMgr.disableAutoVoting(id);
        assertEq(ve.ownerOf(id), alice);
        assertEq(ext.earned(id, address(tA)), 0);
        assertEq(tA.balanceOf(avmEscrow), 1_000e18, "still stuck: AutoVotingEscrow has no ERC20 exit");
    }
}
