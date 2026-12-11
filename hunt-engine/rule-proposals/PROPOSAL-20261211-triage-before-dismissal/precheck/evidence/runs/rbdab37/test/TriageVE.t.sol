// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './TBase.sol';
import 'hardhat/console.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';

// Same code as VoteEscrow; only adds a way to create the first checkpoint, which the
// unmodified delegate() can never do (it underflows on numCheckpoints == 0).
contract VEH is VoteEscrow {
    constructor(address t) VoteEscrow(t) {}

    function seed(uint256 to, uint256 blk) external {
        checkpoints[to][0].fromBlock = blk;
        numCheckpoints[to] = 1;
    }

    function cpLen(uint256 to, uint256 i) external view returns (uint256) {
        return checkpoints[to][i].delegatedTokenIds.length;
    }
}

contract TriageVE is TBase {
    uint256 constant T0 = 1700000000;
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    address constant OP = address(0x0F);

    GolomToken gol;
    VEH ve;

    function go(uint256 t) internal {
        vm.warp(t);
        vm.roll(t / 12);
    }

    function setUp() public {
        go(T0);
        gol = new GolomToken(address(this));
        gol.mintAirdrop(address(this));
        ve = new VEH(address(gol));
    }

    function lockFor(address who, uint256 amt, uint256 dur) internal returns (uint256 id) {
        gol.transfer(who, amt);
        vm.startPrank(who);
        gol.approve(address(ve), amt);
        id = ve.create_lock(amt, dur);
        vm.stopPrank();
    }

    // context: on unmodified state every first delegation reverts
    function test_delegate_unseeded_reverts() public {
        uint256 t = lockFor(BOB, 100e18, 52 weeks);
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        vm.prank(BOB);
        vm.expectRevert(PANIC_UNDER);
        ve.delegate(t, a);
    }

    // rc0d97a-d01, r2c9c4d-s01, rbdab37-s04, r8ad3f3-d01
    function test_redelegation_double_counts() public {
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        uint256 b = lockFor(ALICE, 1e18, 52 weeks);
        uint256 t = lockFor(BOB, 100_000e18, 4 * 52 weeks);
        ve.seed(a, block.number - 1);
        ve.seed(b, block.number - 1);
        go(T0 + 60);
        vm.startPrank(BOB);
        ve.delegate(t, a);
        ve.delegate(t, b);
        vm.stopPrank();
        uint256 p = ve.balanceOfNFT(t);
        ok(p > 0, 'power');
        eq(ve.getVotes(a), p, 'a counts t');
        eq(ve.getVotes(b), p, 'b counts t');
        go(T0 + 120);
        uint256 blk = block.number - 1;
        uint256 sum = ve.getPriorVotes(a, blk) + ve.getPriorVotes(b, blk);
        eq(sum, 2 * ve.balanceOfAtNFT(t, blk), 'counted twice');
        ok(sum > ve.totalSupplyAt(blk), 'votes exceed total ve supply');
    }

    // r2c9c4d-s02, r8ad3f3-d02
    function test_delegate_rewrites_past_checkpoint() public {
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        uint256 t = lockFor(BOB, 100_000e18, 4 * 52 weeks);
        uint256 b0 = block.number;
        ve.seed(a, b0); // a has an (empty) checkpoint at b0
        go(T0 + 1 hours);
        uint256 snap = block.number; // e.g. a proposal's startBlock
        go(T0 + 2 hours);
        eq(ve.getPriorVotes(a, snap), 0, 'no votes at snap before delegation');
        vm.prank(BOB);
        ve.delegate(t, a); // delegated AFTER snap
        go(T0 + 3 hours);
        uint256 v = ve.getPriorVotes(a, snap);
        console.log('votes at past snapshot after later delegation', v);
        eq(v, ve.balanceOfAtNFT(t, snap), 'history rewritten');
        ok(v > 0, 'nonzero');
    }

    // rc0d97a-d02, r2c9c4d-s03, rbdab37-s05, r8ad3f3-d03
    function test_same_block_checkpoint_memory_copy_loses_update() public {
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        uint256 t1 = lockFor(BOB, 10e18, 52 weeks);
        uint256 t2 = lockFor(BOB, 20e18, 52 weeks);
        ve.seed(a, block.number); // checkpoint in the current block
        vm.startPrank(BOB);
        ve.delegate(t1, a); // same-block branch: memory write
        ve.delegate(t2, a);
        vm.stopPrank();
        eq(ve.numCheckpoints(a), 1, 'no new checkpoint');
        // claimed harm: the update is lost. Check whether a's list misses the delegations.
        ok(ve.cpLen(a, 0) < 2, 'update was NOT lost: storage array already pushed by caller');
    }

    // r2c9c4d-s04, rbdab37-s04
    function test_removeDelegation_cannot_undo() public {
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        uint256 t = lockFor(BOB, 100e18, 52 weeks);
        ve.seed(a, block.number - 1);
        vm.prank(BOB);
        ve.delegate(t, a);
        uint256 p = ve.getVotes(a);
        ok(p > 0, 'delegated');
        vm.prank(BOB);
        vm.expectRevert(PANIC_UNDER);
        ve.removeDelegation(t);
        // even if t has its own checkpoint, removal edits t's list, not a's
        ve.seed(t, block.number - 1);
        vm.prank(BOB);
        ve.removeDelegation(t);
        eq(ve.getVotes(a), p, 'a still counts t after removeDelegation');
    }

    // r8ad3f3-d04
    function test_delegation_after_withdraw_counts_zero() public {
        uint256 a = lockFor(ALICE, 1e18, 52 weeks);
        uint256 t = lockFor(BOB, 100e18, 2 weeks);
        ve.seed(a, block.number - 1);
        vm.prank(BOB);
        ve.delegate(t, a);
        go(T0 + 3 weeks);
        vm.prank(BOB);
        ve.withdraw(t);
        go(T0 + 3 weeks + 60);
        eq(ve.getVotes(a), 0, 'burned lock gives no current votes');
        eq(ve.getPriorVotes(a, block.number - 1), 0, 'nor prior votes after burn');
        // and transfers (the "sold lock" path) always revert
        uint256 t2 = lockFor(BOB, 1e18, 2 weeks);
        vm.prank(BOB);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        ve.transferFrom(BOB, ALICE, t2);
    }

    // r2c9c4d-s21
    function test_no_flash_path_transfers_revert() public {
        uint256 t = lockFor(BOB, 1e18, 2 weeks);
        vm.prank(BOB);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        ve.transferFrom(BOB, ALICE, t);
        vm.prank(BOB);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        ve.safeTransferFrom(BOB, ALICE, t);
    }

    // rc0d97a-s10, r8ad3f3-s04, rbdab37-s12
    function test_approved_operator_cannot_withdraw_or_merge() public {
        uint256 t = lockFor(BOB, 100e18, 2 weeks);
        uint256 u = lockFor(BOB, 50e18, 2 weeks);
        vm.prank(BOB);
        ve.approve(OP, t);
        ok(ve.isApprovedOrOwner(OP, t), 'OP approved');
        go(T0 + 3 weeks);
        vm.prank(OP);
        vm.expectRevert();
        ve.withdraw(t);
        // operator for all
        vm.prank(BOB);
        ve.setApprovalForAll(OP, true);
        vm.prank(OP);
        vm.expectRevert(PANIC_ASSERT);
        ve.withdraw(t);
        vm.prank(OP);
        vm.expectRevert(PANIC_ASSERT);
        ve.merge(u, t);
        eq(gol.balanceOf(OP), 0, 'operator never receives tokens (whole tx reverts)');
        // owner can always withdraw
        vm.prank(BOB);
        ve.withdraw(t);
        eq(gol.balanceOf(BOB), 100e18, 'owner withdraw works');
    }

    // r8ad3f3-s11
    function test_undelegated_lock_has_no_governance_votes() public {
        uint256 t = lockFor(BOB, 100_000e18, 4 * 52 weeks);
        go(T0 + 60);
        ok(ve.balanceOfAtNFT(t, block.number - 1) > 0, 'has ve power');
        eq(ve.getPriorVotes(t, block.number - 1), 0, 'no governance votes');
        vm.prank(BOB);
        vm.expectRevert(PANIC_UNDER);
        ve.delegate(t, t); // self-delegation is the same broken path
    }
}
