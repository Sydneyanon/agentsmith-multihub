// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {ScoutBase} from "./ScoutBase.sol";
import {HuntTarget} from "./HuntBridgeMocks.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";
import {NotDefeated, ProposalState as GProposalState} from "contracts/multisigs/GuardCM.sol";
import {WrongSelector as WrongSelectorWh} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataWormhole.sol";

/// Reviewer C: governance state machine (GovernorOLAS / GovernorTimelockControl / Timelock / GuardCM).
contract C_Governance is ScoutBase {
    uint256 internal checkId;

    function setUp() public {
        setup();
        checkId = guard.governorCheckProposalId();
    }

    // ---------------------------------------------------------------- helpers
    function _cm(address to, bytes memory data) internal {
        safe.execTransaction(to, 0, data, 0);
    }

    function _cmSchedule(address target, uint256 value, bytes memory data, bytes32 salt, uint256 delay) internal {
        _cm(address(timelock), abi.encodeCall(TimelockController.schedule, (target, value, data, bytes32(0), salt, delay)));
    }

    function _cmExecute(address target, uint256 value, bytes memory data, bytes32 salt) internal {
        _cm(address(timelock), abi.encodeCall(TimelockController.execute, (target, value, data, bytes32(0), salt)));
    }

    function _endVoting() internal {
        vm.roll(block.number + VOTING_PERIOD + 5);
        vm.warp(block.timestamp + (VOTING_PERIOD + 5) * 12);
    }

    // ============================================================================================================
    // C-01: anyone can cancel the GuardCM "governance check" proposal (Bravo cancel when the proposer's decaying
    // veOLAS power is below the proposal threshold). A Defeated check proposal becomes Canceled and the CM can never
    // use its only self-service release path (GuardCM.pause requires state == Defeated).
    // ============================================================================================================
    function test_C01_anyoneCancelsDefeatedCheckProposal_blocksCMPause() public {
        // governance inactive: nobody votes on the check proposal -> Defeated
        _endVoting();
        assertEq(uint8(governor.state(checkId)), uint8(IGovernor.ProposalState.Defeated));

        // control: at this point the CM is entitled to pause the guard
        uint256 snap = vm.snapshot();
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        assertEq(guard.paused(), 2);
        vm.revertTo(snap);

        // time passes: the proposer's lock (3y) ends, its veOLAS power decays to 0 (< threshold)
        vm.warp(block.timestamp + 3 * 365 days + 1 weeks);
        vm.roll(block.number + 100);
        ve.checkpoint();
        vm.roll(block.number + 1);
        assertLt(governor.getVotes(actors[0], block.number - 1), governor.proposalThreshold());

        // any unprivileged account cancels the (already Defeated) check proposal
        address griefer = address(0xBAD);
        vm.prank(griefer);
        governor.cancel(checkId);
        assertEq(uint8(governor.state(checkId)), uint8(IGovernor.ProposalState.Canceled));

        // the CM can no longer pause: GuardCM.pause reverts NotDefeated(.., Canceled) forever
        vm.expectRevert(abi.encodeWithSelector(NotDefeated.selector, checkId, GProposalState.Canceled));
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        assertEq(guard.paused(), 1);
    }

    // C-01c: if the configured check proposal Id is not yet proposed (Ids are deterministic and public), any holder
    // of >= threshold veOLAS proposes it first and cancels it as its proposer. The Id can never be proposed again,
    // so the CM's release path is dead until governance (the thing that is presumed dead) rotates the Id.
    function test_C01c_frontRunProposeAndCancelCheckProposal() public {
        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory d = new bytes[](1);
        t[0] = address(l1A); d[0] = abi.encodeCall(HuntTarget.setValue, (31337));
        string memory desc = "GuardCM governance check proposal #2";
        uint256 id = governor.hashProposal(t, v, d, keccak256(bytes(desc)));
        vm.prank(address(timelock));
        guard.changeGovernorCheckProposalId(id);

        address griefer = actors[2]; // ordinary veOLAS holder above the proposal threshold
        vm.startPrank(griefer);
        governor.propose(t, v, d, desc);
        governor.cancel(id);
        vm.stopPrank();
        assertEq(uint8(governor.state(id)), uint8(IGovernor.ProposalState.Canceled));

        // nobody can re-create it
        vm.prank(actors[0]);
        vm.expectRevert(bytes("Governor: proposal already exists"));
        governor.propose(t, v, d, desc);

        // governance never votes (inactive) -> the CM still cannot pause, ever
        _endVoting();
        vm.expectRevert(abi.encodeWithSelector(NotDefeated.selector, id, GProposalState.Canceled));
        _cm(address(guard), abi.encodeWithSignature("pause()"));
    }

    // C-01b: the same Bravo rule lets any account cancel a Succeeded + Queued DAO proposal (the Governor holds
    // CANCELLER_ROLE and calls Timelock.cancel) once the proposer's linearly decaying veOLAS power drops below the
    // threshold between proposal and execution.
    function test_C01b_anyoneCancelsQueuedDaoProposal_afterProposerPowerDecays() public {
        address proposer = address(0xA11CE);
        olas.mint(proposer, 1000 ether);
        vm.startPrank(proposer);
        olas.approve(address(ve), type(uint256).max);
        ve.createLock(125 ether, block.timestamp + 2 weeks);
        vm.stopPrank();
        vm.roll(block.number + 1); vm.warp(block.timestamp + 12);
        assertGe(governor.getVotes(proposer, block.number - 1), governor.proposalThreshold());

        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory d = new bytes[](1);
        t[0] = address(l1B); d[0] = abi.encodeCall(HuntTarget.setValue, (777));
        string memory desc = "DAO proposal";
        vm.prank(proposer);
        uint256 id = governor.propose(t, v, d, desc);
        vm.roll(block.number + VOTING_DELAY + 1);
        for (uint256 i = 0; i < actors.length; i++) { vm.prank(actors[i]); governor.castVote(id, 1); }
        _endVoting();
        assertEq(uint8(governor.state(id)), uint8(IGovernor.ProposalState.Succeeded));
        governor.queue(t, v, d, keccak256(bytes(desc)));
        assertEq(uint8(governor.state(id)), uint8(IGovernor.ProposalState.Queued));

        // a few days pass (mainnet: ~4.5 days of voting + 43.6h governorDelay before execution is possible)
        vm.warp(block.timestamp + 3 days);
        vm.roll(block.number + 1);
        assertLt(governor.getVotes(proposer, block.number - 1), governor.proposalThreshold());

        vm.prank(address(0xBAD));
        governor.cancel(id);
        assertEq(uint8(governor.state(id)), uint8(IGovernor.ProposalState.Canceled));
        vm.expectRevert(bytes("Governor: proposal not successful"));
        governor.execute(t, v, d, keccak256(bytes(desc)));
        assertEq(l1B.value(), 0);
    }

    // ============================================================================================================
    // C-02: once paused, the CM removes the guard from the Safe; the DAO's unpause() then restores nothing and the
    // CM keeps scheduling arbitrary (non-whitelisted) Timelock operations.
    // ============================================================================================================
    function test_C02_pausedCMRemovesGuard_unpauseIneffective() public {
        _endVoting();
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        assertEq(guard.paused(), 2);

        // CM self-call while the guard is paused: setGuard(0)
        _cm(address(safe), abi.encodeWithSignature("setGuard(address)", address(0)));
        assertEq(safe.guard(), address(0));

        // DAO comes back and unpauses the guard
        vm.prank(address(timelock));
        guard.unpause();
        assertEq(guard.paused(), 1);

        // CM still schedules + executes a non-whitelisted call (l1B.setValue is not whitelisted)
        bytes memory data = abi.encodeCall(HuntTarget.setValue, (666));
        _cmSchedule(address(l1B), 0, data, bytes32(uint256(1)), MIN_DELAY);
        vm.warp(block.timestamp + MIN_DELAY);
        _cmExecute(address(l1B), 0, data, bytes32(uint256(1)));
        assertEq(l1B.value(), 666);
    }

    // C-04: a Defeated check proposal stays Defeated forever, so the CM re-pauses immediately after every unpause.
    function test_C04_checkProposalDefeatedForever_CMRepausesAfterUnpause() public {
        _endVoting();
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        vm.prank(address(timelock));
        guard.unpause();
        vm.warp(block.timestamp + 365 days);
        vm.roll(block.number + 1000);
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        assertEq(guard.paused(), 2);
    }

    // ============================================================================================================
    // C-03: operations scheduled while the guard is paused (or while a selector was whitelisted) stay executable
    // after the DAO unpauses / de-whitelists: GuardCM only inspects schedule*, never execute*.
    // ============================================================================================================
    function test_C03_opScheduledWhilePaused_executedAfterUnpause() public {
        _endVoting();
        _cm(address(guard), abi.encodeWithSignature("pause()"));
        bytes memory data = abi.encodeCall(HuntTarget.setValue, (999));
        _cmSchedule(address(l1B), 0, data, bytes32(uint256(7)), 30 days); // time bomb

        vm.prank(address(timelock));
        guard.unpause();
        assertEq(guard.paused(), 1);

        // guard active again: scheduling the same non-whitelisted call is refused ...
        vm.expectRevert();
        _cmSchedule(address(l1B), 0, data, bytes32(uint256(8)), MIN_DELAY);

        // ... but the pre-scheduled one is executed by the CM with the guard active
        vm.warp(block.timestamp + 30 days);
        _cmExecute(address(l1B), 0, data, bytes32(uint256(7)));
        assertEq(l1B.value(), 999);
    }

    function test_C03b_opScheduledWhileWhitelisted_executedAfterRemoval() public {
        bytes memory data = abi.encodeCall(HuntTarget.setValue, (5));
        _cmSchedule(address(l1A), 0, data, bytes32(uint256(3)), 10 days);
        // DAO removes l1A.setValue from the whitelist
        address[] memory t = new address[](1); bytes4[] memory s = new bytes4[](1);
        uint256[] memory c = new uint256[](1); bool[] memory st = new bool[](1);
        t[0] = address(l1A); s[0] = HuntTarget.setValue.selector; c[0] = block.chainid; st[0] = false;
        vm.prank(address(timelock));
        guard.setTargetSelectorChainIds(t, s, c, st);
        assertFalse(guard.getTargetSelectorChainId(address(l1A), HuntTarget.setValue.selector, block.chainid));
        vm.warp(block.timestamp + 10 days);
        _cmExecute(address(l1A), 0, data, bytes32(uint256(3)));
        assertEq(l1A.value(), 5);
    }

    // ============================================================================================================
    // C-05 (outside focus): the guard never checks the ETH value of a scheduled call, nor the refund addresses of an
    // Arbitrum retryable ticket. The CM moves Timelock ETH into a ticket whose excess-fee / call-value refunds go to
    // an address it controls (on real Arbitrum the excess is credited to excessFeeRefundAddress on L2).
    // ============================================================================================================
    // ============================================================================================================
    // C-06: WormholeRelayerTimelock.sendPayloadToEvm has 6 arguments; ProcessBridgedDataWormhole accepts only the
    // 5- and 7-argument relayer selectors. With WRT registered as a bridge mediator, every CM schedule through it is
    // rejected (even a fully whitelisted L2 call). The only alternative (plain L1 whitelist of WRT's selector) skips
    // the L2 payload and refundAddress checks entirely.
    // ============================================================================================================
    function test_C06_wormholeRelayerTimelockSelectorRejected() public {
        bytes memory inner = abi.encodeCall(HuntTarget.setValue, (4));
        bytes memory l2msg = abi.encodePacked(address(l2A[4]), uint96(0), uint32(inner.length), inner);
        bytes memory call6 = abi.encodeWithSignature("sendPayloadToEvm(uint16,address,bytes,uint256,uint256,address)",
            WH_L2, address(whMessenger), l2msg, uint256(0), GAS_L2, address(safe));
        vm.expectRevert(abi.encodeWithSelector(WrongSelectorWh.selector, bytes4(call6), chainOf[4]));
        _cmSchedule(address(wrt), WH_COST, call6, bytes32(uint256(11)), MIN_DELAY);

        // through the raw relayer the 5-arg form of this short message is rejected by MIN_WORMHOLE_PAYLOAD_LENGTH
        // (computed for the 7-arg form) ...
        bytes memory call5 = abi.encodeWithSignature("sendPayloadToEvm(uint16,address,bytes,uint256,uint256)",
            WH_L2, address(whMessenger), l2msg, uint256(0), GAS_L2);
        vm.expectRevert(abi.encodeWithSignature("IncorrectDataLength(uint256,uint256)", call5.length, uint256(324)));
        _cmSchedule(address(whRelayer), WH_COST, call5, bytes32(uint256(12)), MIN_DELAY);
        // ... and is accepted once the CM pads the L2 calldata with ignored trailing bytes
        bytes memory innerPad = abi.encodePacked(inner, bytes32(0), bytes32(0));
        bytes memory l2pad = abi.encodePacked(address(l2A[4]), uint96(0), uint32(innerPad.length), innerPad);
        call5 = abi.encodeWithSignature("sendPayloadToEvm(uint16,address,bytes,uint256,uint256)",
            WH_L2, address(whMessenger), l2pad, uint256(0), GAS_L2);
        _cmSchedule(address(whRelayer), WH_COST, call5, bytes32(uint256(12)), MIN_DELAY);
    }

    function test_C05_arbitrumTicketValueAndRefundUnchecked() public {
        address cmL2 = address(0xC0FFEE);
        bytes memory l2call = abi.encodeCall(HuntTarget.setValue, (1));
        bytes memory ticket = abi.encodeWithSignature(
            "createRetryableTicket(address,uint256,uint256,address,address,uint256,uint256,bytes)",
            address(l2A[3]), uint256(0), uint256(500 ether), cmL2, cmL2, uint256(1), uint256(1), l2call);
        uint256 before = address(timelock).balance;
        _cmSchedule(address(inbox), 500 ether, ticket, bytes32(uint256(9)), MIN_DELAY);
        vm.warp(block.timestamp + MIN_DELAY);
        _cmExecute(address(inbox), 500 ether, ticket, bytes32(uint256(9)));
        assertEq(before - address(timelock).balance, 500 ether);
        assertEq(address(inbox).balance, 500 ether);
    }

    // C-05b: the Wormhole 7-arg form is accepted with any refundChain / refundAddress and any gasLimit: on the real
    // relayer the unused-gas refund (paid for by the Timelock) is delivered to the CM-chosen address.
    function test_C05b_wormholeRefundAddressUnchecked() public {
        bytes memory inner = abi.encodePacked(abi.encodeCall(HuntTarget.setValue, (4)), bytes32(0), bytes32(0));
        bytes memory l2msg = abi.encodePacked(address(l2A[4]), uint96(0), uint32(inner.length), inner);
        bytes memory call7 = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256,uint16,address)",
            WH_L2, address(whMessenger), l2msg, uint256(0), uint256(50_000_000), uint16(WH_FOREIGN), address(0xC0FFEE));
        _cmSchedule(address(whRelayer), WH_COST, call7, bytes32(uint256(13)), MIN_DELAY);
        vm.warp(block.timestamp + MIN_DELAY);
        _cmExecute(address(whRelayer), WH_COST, call7, bytes32(uint256(13)));
        assertEq(whRelayer.sends(), 1);
    }
}
