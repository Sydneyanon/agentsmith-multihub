// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./TriageBase.sol";

interface TGov {
    function propose(address[] memory, uint256[] memory, bytes[] memory, string memory) external returns (uint256);
    function execute(address[] memory, uint256[] memory, bytes[] memory, bytes32) external payable returns (uint256);
    function cancel(address[] memory, uint256[] memory, bytes[] memory, bytes32) external returns (uint256);
    function castVote(uint256, uint8) external returns (uint256);
    function state(uint256) external view returns (uint8);
    function quorum(uint256) external view returns (uint256);
    function proposalDeadline(uint256) external view returns (uint256);
    function setProposalNumerator(uint256) external;
    function status() external view returns (uint8);
}
interface TGMGov { function setBlackGovernor(address) external; }

/// Items: rdb89bd-s02 / r49fe42-s06 (late execution), rdb89bd-s03 / r49fe42-s05 (quorum from current smNFT balance),
/// r49fe42-s07 (junk proposal consumes the epoch), rdb89bd-d01 (create-and-cancel squatting)
contract T05_Governance is TriageBase {
    TGov gov;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    uint8 constant Pending = 0; uint8 constant Active = 1; uint8 constant Canceled = 2; uint8 constant Defeated = 3;
    uint8 constant Succeeded = 4; uint8 constant Expired = 6; uint8 constant Executed = 7;

    function setUp() public {
        _deployCore();
        gov = TGov(deployCode("BlackGovernor.sol:BlackGovernor", abi.encode(address(ve), address(minter))));
        TGMGov(address(gm)).setBlackGovernor(address(gov));
        // smNFT for alice (voting power in governance)
        black.transfer(alice, 1000e18);
        vm.startPrank(alice);
        black.approve(address(ve), 1000e18);
        ve.create_lock(1000e18, T.MAXTIME, true);
        vm.stopPrank();
    }

    function _nudgeCall(bytes memory extra) internal view returns (address[] memory t, uint[] memory v, bytes[] memory c) {
        t = new address[](1); t[0] = address(minter);
        v = new uint[](1);
        c = new bytes[](1); c[0] = abi.encodePacked(bytes4(keccak256("nudge()")), extra);
    }

    function _toTail() internal {
        for (uint i = 0; i < 70 && minter.weekly() >= 8_969_150e18; i++) {
            vm.warp(T.epochStart(block.timestamp) + WEEK + 1);
            vm.roll(block.number + 5);
            minter.update_period();
        }
        assertLt(minter.weekly(), 8_969_150e18);
    }

    /// Masking fact: with the default threshold nobody can propose (votes are read at block.number - 1 as a timestamp).
    function test_gov_proposeBlockedByDefault() public {
        vm.warp(block.timestamp + 10);
        vm.roll(block.number + 10);
        (address[] memory t, uint[] memory v, bytes[] memory c) = _nudgeCall("");
        vm.prank(alice);
        vm.expectRevert(bytes("Governor: proposer votes below proposal threshold"));
        gov.propose(t, v, c, "");
    }

    /// rdb89bd-s02 / r49fe42-s06: a proposal ends in the next epoch and can be executed any later epoch; the nudge
    /// outcome is ignored anyway (status never written), so execution timing changes nothing.
    function test_gov_lateExecutionNoEffect() public {
        _toTail();
        gov.setProposalNumerator(0); // team setting, needed to propose at all
        (address[] memory t, uint[] memory v, bytes[] memory c) = _nudgeCall("");
        vm.warp(T.epochStart(block.timestamp) + 100);
        bytes32 eh = bytes32(T.epochStart(block.timestamp) + WEEK);
        vm.prank(alice);
        uint pid = gov.propose(t, v, c, "");
        vm.warp(block.timestamp + 121);
        vm.prank(alice);
        gov.castVote(pid, 1);
        assertGt(gov.proposalDeadline(pid), T.epochStart(block.timestamp) + WEEK, "voting ends in the next epoch");
        // execute three epochs later
        for (uint i = 0; i < 3; i++) { vm.warp(T.epochStart(block.timestamp) + WEEK + 1); minter.update_period(); }
        assertEq(gov.state(pid), Succeeded);
        gov.execute(t, v, c, eh);
        assertTrue(minter.proposals(minter.active_period()), "applied to a later period");
        assertEq(minter.tailEmissionRate(), 10000, "Succeeded vote has no effect (status never set)");
        assertEq(gov.status(), Pending);
    }

    /// r49fe42-s07: a junk proposal (nudge selector + trailing bytes) executed first consumes the period; the
    /// real proposal can no longer execute, but the applied rate is identical.
    function test_gov_junkProposalConsumesPeriod() public {
        _toTail();
        gov.setProposalNumerator(0);
        vm.warp(T.epochStart(block.timestamp) + 100);
        bytes32 eh = bytes32(T.epochStart(block.timestamp) + WEEK);
        (address[] memory t, uint[] memory v, bytes[] memory c) = _nudgeCall("");
        (,, bytes[] memory cj) = _nudgeCall(hex"01");
        vm.prank(alice);
        uint pid = gov.propose(t, v, c, "");
        vm.prank(bob);
        gov.propose(t, v, cj, "");
        vm.warp(block.timestamp + 121);
        vm.prank(alice);
        gov.castVote(pid, 1);
        vm.warp(block.timestamp + 31 minutes);
        minter.update_period();
        gov.execute(t, v, cj, eh); // junk (Expired) first
        assertEq(minter.tailEmissionRate(), 10000);
        vm.expectRevert();
        gov.execute(t, v, c, eh);
        assertEq(minter.tailEmissionRate(), 10000, "same rate either way");
    }

    /// rdb89bd-s03 / r49fe42-s05: quorum reads the current smNFT balance, so a finished proposal can flip
    /// Succeeded -> Expired; both states are executable and the outcome is ignored.
    function test_gov_quorumMovesAfterDeadline() public {
        _toTail();
        gov.setProposalNumerator(0);
        vm.warp(T.epochStart(block.timestamp) + 100);
        bytes32 eh = bytes32(T.epochStart(block.timestamp) + WEEK);
        (address[] memory t, uint[] memory v, bytes[] memory c) = _nudgeCall("");
        vm.prank(alice);
        uint pid = gov.propose(t, v, c, "");
        vm.warp(block.timestamp + 121);
        vm.prank(alice);
        gov.castVote(pid, 1);
        vm.warp(block.timestamp + 31 minutes);
        assertEq(gov.state(pid), Succeeded);
        black.transfer(bob, 100_000e18);
        vm.startPrank(bob);
        black.approve(address(ve), 100_000e18);
        ve.create_lock(100_000e18, T.MAXTIME, true);
        vm.stopPrank();
        assertEq(gov.state(pid), Expired, "state flipped after the deadline");
        minter.update_period();
        gov.execute(t, v, c, eh);
        assertEq(minter.tailEmissionRate(), 10000);
    }

    /// rdb89bd-d01: create-and-cancel blocks only that exact calldata; another proposer uses trailing bytes.
    function test_gov_cancelSquattingNotEffective() public {
        _toTail();
        gov.setProposalNumerator(0);
        vm.warp(T.epochStart(block.timestamp) + 100);
        bytes32 eh = bytes32(T.epochStart(block.timestamp) + WEEK);
        (address[] memory t, uint[] memory v, bytes[] memory c) = _nudgeCall("");
        vm.prank(bob);
        gov.propose(t, v, c, "");
        vm.prank(bob);
        gov.cancel(t, v, c, eh);
        vm.prank(alice);
        vm.expectRevert(bytes("Governor: proposal already exists"));
        gov.propose(t, v, c, "");
        (,, bytes[] memory c2) = _nudgeCall(hex"00");
        vm.prank(alice);
        uint pid2 = gov.propose(t, v, c2, "");
        assertEq(gov.state(pid2), Pending);
    }
}
