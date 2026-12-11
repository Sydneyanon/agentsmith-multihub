// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {BlackGovernor} from "contracts/BlackGovernor.sol";
import {IBlackHoleVotes} from "contracts/interfaces/IBlackHoleVotes.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";
import {IMinter} from "contracts/interfaces/IMinter.sol";

/// claim C-03: L2Governor declares `ProposalState public status` and never writes it, so it is
///   always `Pending`. MinterUpgradeable.nudge() reads `status()` and therefore always takes the
///   `else` branch (tailEmissionRate = 10000): a Succeeded (or Defeated) nudge proposal changes nothing.
/// claim C-04: L2Governor._proposal checks `getVotes(proposer, block.number - 1)`; the votes token is
///   timestamp-based, so a block number (~6e7) is read as a 1971 timestamp and returns 0 votes. With
///   any non-zero proposalNumerator (default 2 = 0.2%) nobody can ever propose.
contract C03_GovernorStatusIgnored is BaseC {
    BlackGovernor internal gov;

    function _setupGov() internal returns (uint256 aliceId) {
        _deployCore(1);
        gov = new BlackGovernor(IBlackHoleVotes(address(ve)), address(minter));
        vm.prank(admin);
        gm.setBlackGovernor(address(gov));
        aliceId = _lock(alice, 10_000_000e18, 4 * 365 days, true);     // smNFT: governance voting power
    }

    function _proposal() internal view returns (address[] memory t, uint256[] memory v, bytes[] memory c) {
        t = new address[](1); t[0] = address(minter);
        v = new uint256[](1);
        c = new bytes[](1); c[0] = abi.encodeWithSelector(IMinter.nudge.selector);
    }

    function test_C04_nobodyCanProposeBlockNumberUsedAsTimestamp() public {
        _setupGov();
        vm.warp(block.timestamp + 10);
        uint256 votesNow = ve.getsmNFTPastVotes(alice, block.timestamp - 1);
        uint256 threshold = gov.proposalThreshold();
        emit log_named_uint("alice smNFT votes (by timestamp)", votesNow);
        emit log_named_uint("proposal threshold             ", threshold);
        emit log_named_uint("votes read at block.number - 1 ", ve.getsmNFTPastVotes(alice, block.number - 1));
        assertGt(votesNow, threshold * 100, "alice holds >100x the threshold");

        (address[] memory t, uint256[] memory v, bytes[] memory c) = _proposal();
        vm.prank(alice);
        vm.expectRevert(bytes("Governor: proposer votes below proposal threshold"));
        gov.propose(t, v, c, "nudge up");
    }

    function test_C03_succeededProposalIsIgnoredByNudge() public {
        _setupGov();
        gov.setProposalNumerator(0);   // team config (allowed: <= MAX) so proposing is possible despite C-04

        // run the emission schedule into the tail (weekly < TAIL_START), ~67 epochs
        uint256 t = block.timestamp;
        while (minter.weekly() >= minter.TAIL_START()) {
            t += WEEK;
            vm.warp(t);
            gm.distributeAll();
        }
        uint256 weeklyBefore = minter.weekly();

        // a nudge-up proposal in this epoch
        (address[] memory tg, uint256[] memory v, bytes[] memory c) = _proposal();
        vm.warp(t + 10);
        vm.prank(alice);
        uint256 pid = gov.propose(tg, v, c, "nudge up");
        bytes32 epochHash = bytes32(_epochStart(t + 10) + WEEK);

        vm.warp(t + 10 + 121);
        vm.prank(alice);
        gov.castVote(pid, 1);                                   // For
        vm.warp(t + 10 + 120 + 1800 + 1);
        assertEq(uint256(gov.state(pid)), uint256(IGovernor.ProposalState.Succeeded), "proposal passed");

        // epoch flip, then execute the passed proposal
        gm.distributeAll();
        gov.execute(tg, v, c, epochHash);
        assertEq(uint256(gov.status()), uint256(IGovernor.ProposalState.Pending), "status never written");
        assertEq(minter.tailEmissionRate(), 10_000, "nudge applied the 'no result' branch");
        assertTrue(minter.tailEmissionRate() != minter.PROPOSAL_INCREASE());

        // the next epoch's emission is not increased by 1%
        uint256 nextT = _epochStart(block.timestamp) + WEEK;
        vm.warp(nextT);
        gm.distributeAll();
        emit log_named_uint("weekly before vote", weeklyBefore);
        emit log_named_uint("weekly after      ", minter.weekly());
        assertEq(minter.weekly(), weeklyBefore, "no +1% despite a Succeeded vote");
    }
}
