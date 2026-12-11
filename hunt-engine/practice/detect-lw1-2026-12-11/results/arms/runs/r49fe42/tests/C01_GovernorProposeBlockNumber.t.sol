// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {BlackGovernor} from "contracts/BlackGovernor.sol";
import {IBlackHoleVotes} from "contracts/interfaces/IBlackHoleVotes.sol";
import {IMinter} from "contracts/interfaces/IMinter.sol";

/// C-01: L2Governor._proposal checks the proposer's votes at `block.number - 1` and passes it to a
/// timestamp-keyed getVotes(). On a real chain block.number << block.timestamp, so the lookup lands decades in
/// the past and returns 0: no one can ever create a proposal, so Minter.nudge can never be executed.
contract C01_GovernorProposeBlockNumber is BaseC {
    BlackGovernor internal gov;

    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
        gov = new BlackGovernor(IBlackHoleVotes(address(ve)), address(minter));
        gm.setBlackGovernor(address(gov));

        // bob owns the only veNFTs: a supermassive (smNFT) lock = all governance voting power
        vm.startPrank(bob);
        black.approve(address(ve), type(uint256).max);
        ve.create_lock(1_000_000e18, 2 * WEEK, true);
        vm.stopPrank();
        // alice: a normal lock too, so the threshold is not trivially zero
        vm.startPrank(alice);
        black.approve(address(ve), type(uint256).max);
        ve.create_lock(1_000e18, 4 * 365 days, false);
        vm.stopPrank();

        vm.warp(block.timestamp + 1 hours);
        vm.roll(block.number + 1800);
    }

    function test_C01_proposeAlwaysRevertsForMajorityHolder() public {
        uint256 threshold = gov.proposalThreshold();
        // bob's real governance votes (timestamp-keyed) are far above the threshold
        uint256 realVotes = gov.getVotes(bob, block.timestamp - 1);
        assertGt(threshold, 0, "threshold > 0");
        assertGt(realVotes, threshold, "bob clearly qualifies");
        // but the governor reads votes at a 'timestamp' equal to block.number - 1 (~1971)
        assertEq(gov.getVotes(bob, block.number - 1), 0, "lookup by block number returns 0");

        address[] memory targets = new address[](1);
        targets[0] = address(minter);
        uint256[] memory values = new uint256[](1);
        bytes[] memory calldatas = new bytes[](1);
        calldatas[0] = abi.encodeWithSelector(IMinter.nudge.selector);

        vm.prank(bob);
        vm.expectRevert(bytes("Governor: proposer votes below proposal threshold"));
        gov.propose(targets, values, calldatas, "nudge");
    }
}
