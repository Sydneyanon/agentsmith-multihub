// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {TrailsIntentEntrypoint} from "src/TrailsIntentEntrypoint.sol";
import {TestToken} from "./BBase.sol";

contract BEntrypointTest is Test {
    TrailsIntentEntrypoint ep;
    TestToken token;

    uint256 userPk = 0xA11CE;
    address user;
    address intentAddr = address(0x1117);
    address feeCollector = address(0xFEE);
    address attacker = address(0xBAD);

    function setUp() public {
        ep = new TrailsIntentEntrypoint();
        token = new TestToken();
        user = vm.addr(userPk);
        token.mint(user, 1_000_000e6);
        vm.prank(user);
        token.approve(address(ep), type(uint256).max);
    }

    function _digest(
        address _user,
        address _token,
        uint256 amount,
        address _intent,
        uint256 deadline,
        uint256 nonce,
        uint256 feeAmount,
        address _feeCollector
    ) internal view returns (bytes32) {
        bytes32 th = ep.TRAILS_INTENT_TYPEHASH();
        bytes32 structHash = keccak256(
            abi.encode(
                th, _user, _token, amount, _intent, deadline, block.chainid, nonce, feeAmount, _feeCollector
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", ep.DOMAIN_SEPARATOR(), structHash));
    }

    function _sign(bytes32 digest) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        (v, r, s) = vm.sign(userPk, digest);
    }

    // SOUND: a correctly signed deposit succeeds and moves exactly amount+fee.
    function test_sound_deposit_happy_path() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;
        bytes32 d = _digest(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector);
        (uint8 v, bytes32 r, bytes32 s) = _sign(d);

        vm.prank(attacker); // permissionless relayer
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector, v, r, s);

        assertEq(token.balanceOf(intentAddr), amount);
        assertEq(token.balanceOf(feeCollector), fee);
        assertEq(ep.nonces(user), 1);
    }

    // SOUND: feeAmount/feeCollector are now signed (SEQ-1 fix). Tampering with
    // the fee breaks the signature -> revert. Confirms the drain is closed.
    function test_sound_cannot_tamper_fee() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;
        bytes32 d = _digest(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector);
        (uint8 v, bytes32 r, bytes32 s) = _sign(d);

        // Attacker inflates fee + redirects to own collector, reusing user's sig.
        vm.prank(attacker);
        vm.expectRevert(TrailsIntentEntrypoint.InvalidIntentSignature.selector);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, 900_000e6, attacker, v, r, s);
    }

    // SOUND: replay of the same intent reverts (nonce advances; digest marked used).
    function test_sound_replay_blocked() public {
        uint256 amount = 100e6;
        uint256 deadline = block.timestamp + 1 days;
        bytes32 d = _digest(user, address(token), amount, intentAddr, deadline, 0, 0, address(0));
        (uint8 v, bytes32 r, bytes32 s) = _sign(d);

        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, 0, address(0), v, r, s);
        // Same call again: nonce is now 1, signed nonce 0 -> InvalidNonce.
        vm.expectRevert(TrailsIntentEntrypoint.InvalidNonce.selector);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, 0, address(0), v, r, s);
    }

    // SOUND: deadline enforced.
    function test_sound_deadline_enforced() public {
        uint256 amount = 100e6;
        uint256 deadline = block.timestamp + 1 days;
        bytes32 d = _digest(user, address(token), amount, intentAddr, deadline, 0, 0, address(0));
        (uint8 v, bytes32 r, bytes32 s) = _sign(d);
        vm.warp(deadline + 1);
        vm.expectRevert(TrailsIntentEntrypoint.IntentExpired.selector);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, 0, address(0), v, r, s);
    }

    // SEEN (low): fee is NOT paid when feeCollector==0 even though feeAmount>0
    // was signed; and amount is pulled to intentAddr regardless. No loss, but the
    // signed feeAmount can be silently skipped by the relayer by passing the
    // signed-with-collector intent... (collector is signed, so cannot be zeroed
    // without breaking sig). Documented here as checked -> sound.
    function test_sound_fee_requires_signed_collector() public {
        uint256 amount = 100e6;
        uint256 fee = 5e6;
        uint256 deadline = block.timestamp + 1 days;
        // Signed WITH a real collector.
        bytes32 d = _digest(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector);
        (uint8 v, bytes32 r, bytes32 s) = _sign(d);
        // Relayer tries to skip the fee by passing feeCollector=0 -> sig breaks.
        vm.expectRevert(TrailsIntentEntrypoint.InvalidIntentSignature.selector);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, fee, address(0), v, r, s);
    }
}
