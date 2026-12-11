// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './TBase.sol';
import {GovernorAlpha} from '../../contracts/governance/GovernerBravo.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';

contract MockComp {
    mapping(uint256 => uint96) public v;

    function setVotes(uint256 id, uint96 x) external {
        v[id] = x;
    }

    function getPriorVotes(uint256 id, uint256) external view returns (uint96) {
        return v[id];
    }
}

contract MockVE {
    mapping(uint256 => address) public ownerOf;

    function setOwner(uint256 id, address o) external {
        ownerOf[id] = o;
    }
}

contract MockTimelock {
    mapping(bytes32 => bool) public queuedTransactions;

    function delay() external pure returns (uint256) {
        return 2 days;
    }

    function GRACE_PERIOD() external pure returns (uint256) {
        return 14 days;
    }

    function queueTransaction(address t, uint256 v, string calldata s, bytes calldata d, uint256 eta) external returns (bytes32 h) {
        h = keccak256(abi.encode(t, v, s, d, eta));
        queuedTransactions[h] = true;
    }

    function cancelTransaction(address, uint256, string calldata, bytes calldata, uint256) external {}
}

contract TriageGov is TBase {
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);

    function _args(uint256 n)
        internal
        pure
        returns (address[] memory t, uint256[] memory v, string[] memory s, bytes[] memory c)
    {
        t = new address[](1);
        v = new uint256[](1);
        s = new string[](1);
        c = new bytes[](1);
        t[0] = address(uint160(0x1000 + n));
        s[0] = 'f()';
    }

    // rc0d97a-s14, r2c9c4d-s07
    function test_cancel_by_anyone_needs_a_proposal_that_cannot_exist() public {
        vm.warp(1700000000);
        vm.roll(141666666);
        GolomToken gol = new GolomToken(address(this));
        gol.mintAirdrop(address(this));
        VoteEscrow ve = new VoteEscrow(address(gol));
        gol.approve(address(ve), 1_000_000e18);
        uint256 id = ve.create_lock(1_000_000e18, 4 * 52 weeks);
        GovernorAlpha g = new GovernorAlpha(address(new MockTimelock()), address(ve), address(0xdead), address(ve));
        vm.roll(block.number + 5);
        (address[] memory t, uint256[] memory v, string[] memory s, bytes[] memory c) = _args(1);
        vm.expectRevert(bytes('GovernorAlpha::propose: proposer votes below proposal threshold'));
        g.propose(id, t, v, s, c, 'x');
        eq(g.proposalCount(), 0, 'no proposal can exist');
        vm.expectRevert(bytes('GovernorAlpha::state: invalid proposal id'));
        g.cancel(1);
    }

    // r2c9c4d-s05, r8ad3f3-s06, r2c9c4d-s06
    function test_queue_one_per_block_is_liveness_only() public {
        vm.warp(1700000000);
        vm.roll(100);
        MockComp comp = new MockComp();
        MockVE mve = new MockVE();
        GovernorAlpha g = new GovernorAlpha(address(new MockTimelock()), address(comp), address(0xdead), address(mve));
        eq(g.votingPeriod(), 17280, 'voting period blocks');
        // 17280 blocks * 12 s = 207360 s = 2.4 days (comment says ~3 days at 15 s)
        mve.setOwner(1, ALICE);
        mve.setOwner(2, BOB);
        comp.setVotes(1, 500_000e18);
        comp.setVotes(2, 500_000e18);
        (address[] memory t, uint256[] memory v, string[] memory s, bytes[] memory c) = _args(1);
        vm.prank(ALICE);
        uint256 p1 = g.propose(1, t, v, s, c, 'a');
        (t, v, s, c) = _args(2);
        vm.prank(BOB);
        uint256 p2 = g.propose(2, t, v, s, c, 'b');
        vm.roll(block.number + 2);
        vm.prank(ALICE);
        g.castVote(1, p1, true);
        vm.prank(ALICE);
        g.castVote(1, p2, true);
        // proposalLatestBlock was initialised with block.timestamp (separate bug); jump past it
        vm.roll(1700000000 + 1);
        eq(uint256(g.state(p1)), 4, 'p1 succeeded');
        g.queue(p1);
        vm.expectRevert(bytes('cannot queue in same block'));
        g.queue(p2);
        vm.roll(block.number + 1);
        g.queue(p2);
        eq(uint256(g.state(p2)), 5, 'p2 queued one block later');
    }
}
