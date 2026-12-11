// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {BlackGovernor} from "contracts/BlackGovernor.sol";
import {IBlackHoleVotes} from "contracts/interfaces/IBlackHoleVotes.sol";
import {IMinter} from "contracts/interfaces/IMinter.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";

/// C-02: Minter.nudge() decides the tail emission rate from IBlackGovernor.status(), documented as
/// "Stores most recent voting result. Will be either Defeated, Succeeded or Expired". L2Governor declares
/// `ProposalState public status` but never writes it (execute() only shadows it with a local). status() is
/// therefore always Pending (0), and every executed nudge sets tailEmissionRate = 10000: a Succeeded vote
/// can never raise emissions (+1%) and a Defeated vote can never lower them (-1%).
contract C02_GovernorStatusNeverSet is BaseC {
    BlackGovernor internal gov;
    uint256 internal constant TAIL_START = 8_969_150 * 1e18;

    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
        gov = new BlackGovernor(IBlackHoleVotes(address(ve)), address(minter));
        gm.setBlackGovernor(address(gov));

        vm.startPrank(bob);
        black.approve(address(ve), type(uint256).max);
        ve.create_lock(1_000_000e18, 2 * WEEK, true); // smNFT: governance voting power
        vm.stopPrank();

        // run the public emission schedule until the tail phase (weekly < TAIL_START), where nudge applies
        uint256 n;
        while (minter.weekly() >= TAIL_START) {
            _toNextEpoch();
            minter.update_period();
            n++;
            require(n < 200, "loop");
        }
        _toNextEpoch();
        minter.update_period();
        // move into the epoch's voting window
        vm.warp(block.timestamp + 400);
    }

    function test_C02_succeededProposalDoesNotRaiseTailRate() public {
        address[] memory targets = new address[](1);
        targets[0] = address(minter);
        uint256[] memory values = new uint256[](1);
        bytes[] memory calldatas = new bytes[](1);
        calldatas[0] = abi.encodeWithSelector(IMinter.nudge.selector);

        // Only to get past C-01 (block.number used as a timestamp in _proposal): make block.number >= timestamp.
        vm.roll(block.timestamp + 10);
        bytes32 epochHash = bytes32(BlackTimeLibrary.epochNext(block.timestamp));
        vm.prank(bob);
        uint256 pid = gov.propose(targets, values, calldatas, "raise tail emissions");

        vm.warp(block.timestamp + gov.votingDelay() + 1);
        vm.prank(bob);
        gov.castVote(pid, 1); // For, 100% of smNFT votes -> quorum met
        vm.warp(block.timestamp + gov.votingPeriod() + 1);

        assertEq(uint8(gov.state(pid)), uint8(IGovernor.ProposalState.Succeeded), "vote succeeded");

        // anyone executes
        vm.prank(carol);
        gov.execute(targets, values, calldatas, epochHash);

        // the stored result the minter reads was never updated
        assertEq(uint8(gov.status()), uint8(IGovernor.ProposalState.Pending), "status still Pending");
        // Succeeded should set PROPOSAL_INCREASE (10100); the minter applied the neutral 10000 instead
        assertEq(minter.tailEmissionRate(), 10_000, "succeeded vote ignored");
        assertTrue(minter.tailEmissionRate() != minter.PROPOSAL_INCREASE());

        // the next emission is not increased
        uint256 weeklyBefore = minter.weekly();
        _toNextEpoch();
        minter.update_period();
        assertEq(minter.weekly(), weeklyBefore, "tail emission unchanged despite passed proposal");
    }
}
