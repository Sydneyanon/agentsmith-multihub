// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {ScoutBase} from "./ScoutBase.sol";
import {HuntTarget} from "./HuntBridgeMocks.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

/// Reviewer B: bridges and GuardCM bridge verifiers.
contract ReviewerBTest is ScoutBase {
    address internal constant CM_EOA = address(0xBAD);

    function setUp() public { setup(); }

    // ---------------------------------------------------------------- helpers
    function _l2msg(address target, uint256 v) internal pure returns (bytes memory) {
        bytes memory p = abi.encodeCall(HuntTarget.setValue, (v));
        return abi.encodePacked(target, uint96(0), uint32(p.length), p);
    }

    function _schedule(address target, uint256 value, bytes memory data, bytes32 salt) internal returns (bytes memory) {
        return abi.encodeCall(TimelockController.schedule, (target, value, data, bytes32(0), salt, MIN_DELAY));
    }

    function _cmExec(bytes memory timelockCall) internal {
        safe.execTransaction(address(timelock), 0, timelockCall, 0);
    }

    function _cmScheduleAndExecute(address target, uint256 value, bytes memory data, bytes32 salt) internal {
        _cmExec(_schedule(target, value, data, salt));
        vm.warp(block.timestamp + MIN_DELAY + 1);
        _cmExec(abi.encodeCall(TimelockController.execute, (target, value, data, bytes32(0), salt)));
    }

    // ---------------------------------------------------------------- B1
    /// The only L1 sender WormholeMessenger accepts is WormholeRelayerTimelock (its whole purpose; proposal_09 moves
    /// Celo's source governor to it). Its entry point sendPayloadToEvm has 6 args; ProcessBridgedDataWormhole only knows
    /// the 5- and 7-arg selectors of the raw relayer, so GuardCM refuses every CM message to Celo, while the raw-relayer
    /// route the guard does accept is rejected on L2. The CM cannot perform any whitelisted Celo action.
    function test_B1_guardRefusesWormholeRelayerTimelock() public {
        bytes memory l2m = _l2msg(address(l2A[4]), 7);
        bytes memory wrtCall = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256,address)",
            WH_L2, address(whMessenger), l2m, uint256(0), GAS_L2, address(timelock));
        bytes4 sel = bytes4(keccak256("sendPayloadToEvm(uint16,address,bytes,uint256,uint256,address)"));

        // (a) the CM schedules the whitelisted Celo call through WormholeRelayerTimelock: refused by the guard
        vm.expectRevert(abi.encodeWithSignature("WrongSelector(bytes4,uint256)", sel, uint256(42220)));
        _cmExec(_schedule(address(wrt), WH_COST, wrtCall, bytes32("b1a")));

        // (b) control: the very same call, made by the Timelock (DAO path), is valid and executes the call on Celo
        uint256 id = whRelayer.numMsgs();
        vm.prank(address(timelock));
        (bool ok,) = address(wrt).call{value: WH_COST}(wrtCall);
        assertTrue(ok, "wrt call by timelock");
        assertTrue(whRelayer.relay(id), "delivery via WRT succeeds");
        assertEq(l2A[4].value(), 7, "DAO route reaches Celo");

        // (c) the route the guard accepts (raw relayer, 7-arg) is rejected by WormholeMessenger on Celo
        bytes memory rawCall = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256,uint16,address)",
            WH_L2, address(whMessenger), _l2msg(address(l2A[4]), 9), uint256(0), GAS_L2, WH_ETH, address(timelock));
        id = whRelayer.numMsgs();
        _cmScheduleAndExecute(address(whRelayer), WH_COST, rawCall, bytes32("b1c"));
        assertFalse(whRelayer.relay(id), "raw relayer message rejected on L2 (source governor is WRT)");
        assertEq(l2A[4].value(), 7, "CM could not change the whitelisted Celo value");
    }

    /// Once registered, an L1 bridge mediator can never be unregistered (verifierL2 must be a non-zero contract), so
    /// the DAO cannot fall back to plain target/selector whitelisting for WormholeRelayerTimelock.
    function test_B4_bridgeMediatorCannotBeUnregistered() public {
        address[] memory m1 = new address[](1); address[] memory v = new address[](1);
        uint256[] memory c = new uint256[](1); address[] memory m2 = new address[](1);
        m1[0] = address(wrt); v[0] = address(0); c[0] = 42220; m2[0] = address(whMessenger);
        vm.prank(address(timelock));
        vm.expectRevert(abi.encodeWithSignature("ZeroAddress()"));
        guard.setBridgeMediatorL1BridgeParams(m1, v, c, m2);
    }

    // ---------------------------------------------------------------- B2
    /// MIN_WORMHOLE_PAYLOAD_LENGTH (324) is the minimum of the 7-arg encoding; it is also applied to the 5-arg
    /// selector whose minimum is 260. A 5-arg message carrying one whitelisted one-argument call is 292 bytes: refused.
    function test_B2_wormholeFiveArgLengthTooStrict() public {
        bytes memory raw5 = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256)",
            WH_L2, address(whMessenger), _l2msg(address(l2A[4]), 5), uint256(0), GAS_L2);
        assertEq(raw5.length, 292);
        vm.expectRevert(abi.encodeWithSignature("IncorrectDataLength(uint256,uint256)", uint256(292), uint256(324)));
        _cmExec(_schedule(address(whRelayer), WH_COST, raw5, bytes32("b2")));

        // same L2 message in the 7-arg form passes the guard
        bytes memory raw7 = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256,uint16,address)",
            WH_L2, address(whMessenger), _l2msg(address(l2A[4]), 5), uint256(0), GAS_L2, WH_ETH, address(timelock));
        _cmExec(_schedule(address(whRelayer), WH_COST, raw7, bytes32("b2b")));
    }

    // ---------------------------------------------------------------- B3
    /// ProcessBridgedDataArbitrum checks only `to` + selector of the retryable ticket; GuardCM never checks the
    /// schedule value. The CM can attach any amount of Timelock ETH to a whitelisted ticket and name itself
    /// excessFeeRefundAddress / callValueRefundAddress (beneficiary). On Arbitrum the unused submission cost and excess
    /// deposit are credited to excessFeeRefundAddress, and the beneficiary can cancel the ticket to take l2CallValue.
    function test_B3_arbitrumRefundAddressesUnchecked() public {
        uint256 amount = 900 ether;
        bytes memory ticket = abi.encodeWithSignature(
            "unsafeCreateRetryableTicket(address,uint256,uint256,address,address,uint256,uint256,bytes)",
            address(l2A[3]), uint256(0), amount, CM_EOA, CM_EOA, uint256(0), uint256(0),
            abi.encodeCall(HuntTarget.setValue, (1)));
        uint256 before = address(timelock).balance;
        _cmScheduleAndExecute(address(inbox), amount, ticket, bytes32("b3"));
        assertEq(before - address(timelock).balance, amount, "Timelock ETH sent into a ticket refunding to the CM");
        assertEq(address(inbox).balance, amount);

        // Same for the Wormhole 7-arg relayer: refundAddress (unused-gas refund) is free for the CM to choose.
        bytes memory raw7 = abi.encodeWithSignature(
            "sendPayloadToEvm(uint16,address,bytes,uint256,uint256,uint16,address)",
            WH_L2, address(whMessenger), _l2msg(address(l2A[4]), 5), uint256(0), uint256(50_000_000), WH_ETH, CM_EOA);
        _cmExec(_schedule(address(whRelayer), WH_COST, raw7, bytes32("b3b")));
    }
}
