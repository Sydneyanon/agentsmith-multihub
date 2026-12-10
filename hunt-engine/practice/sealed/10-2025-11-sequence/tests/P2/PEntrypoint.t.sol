// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {TrailsIntentEntrypoint} from "src/TrailsIntentEntrypoint.sol";

contract PPermitToken is ERC20, ERC20Permit {
    constructor() ERC20("USD Coin", "USDC") ERC20Permit("USD Coin") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

/// Prover 2 replay of reviewer D's entrypoint observations (D-S07, D-S08).
contract P2EntrypointTest is Test {
    TrailsIntentEntrypoint ep;
    PPermitToken token;
    uint256 userPk = 0xA11CE;
    address user;
    address intentAddr = address(0x1117);
    address feeCollector = address(0xFEE);
    address attacker = address(0xBAD);
    address relayer = address(0x4E1);

    bytes32 constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    function setUp() public {
        ep = new TrailsIntentEntrypoint();
        token = new PPermitToken();
        user = vm.addr(userPk);
        token.mint(user, 1_000e6);
    }

    function _intentSig(uint256 amount, uint256 deadline, uint256 nonce, uint256 fee, address collector)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                ep.TRAILS_INTENT_TYPEHASH(),
                user,
                address(token),
                amount,
                intentAddr,
                deadline,
                block.chainid,
                nonce,
                fee,
                collector
            )
        );
        (v, r, s) = vm.sign(userPk, keccak256(abi.encodePacked("\x19\x01", ep.DOMAIN_SEPARATOR(), structHash)));
    }

    function _permitSig(uint256 value, uint256 deadline) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 structHash =
            keccak256(abi.encode(PERMIT_TYPEHASH, user, address(ep), value, token.nonces(user), deadline));
        (v, r, s) = vm.sign(userPk, keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash)));
    }

    // ================= D-S07 =================
    /// Permit front-run reverts depositToIntentWithPermit, but the intent nonce is not consumed and the
    /// allowance is already set, so the same intent still completes via depositToIntent.
    function test_DS07_permitFrontRun_revertsDeposit_butIntentStillCompletable() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;
        (uint8 v, bytes32 r, bytes32 s) = _intentSig(amount, deadline, 0, fee, feeCollector);
        (uint8 pv, bytes32 pr, bytes32 ps) = _permitSig(amount + fee, deadline);

        vm.prank(attacker);
        token.permit(user, address(ep), amount + fee, deadline, pv, pr, ps);

        vm.prank(relayer);
        vm.expectRevert();
        ep.depositToIntentWithPermit(
            user, address(token), amount, amount + fee, intentAddr, deadline, 0, fee, feeCollector, pv, pr, ps, v, r, s
        );
        assertEq(ep.nonces(user), 0, "intent not consumed");

        vm.prank(relayer);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector, v, r, s);
        assertEq(token.balanceOf(intentAddr), amount);
        assertEq(token.balanceOf(feeCollector), fee);
        assertEq(token.allowance(user, address(ep)), 0);

        // harm (step 05b): none in amounts (availability only). The user pays exactly what they signed for,
        // the front-runner gains nothing; only the permit path call was reverted once.
        assertEq(token.balanceOf(user), 1_000e6 - amount - fee, "user paid exactly amount + fee, no extra loss");
        assertEq(token.balanceOf(attacker), 0, "front-runner gains 0");
        assertEq(ep.nonces(user), 1, "intent consumed exactly once by the completed deposit");
    }

    // ================= D-S08 =================
    /// feeAmount > 0 with feeCollector == 0 leaves a feeAmount allowance on the entrypoint; it cannot be moved
    /// without a fresh user-signed intent.
    function test_DS08_zeroCollector_leavesAllowance_notSpendableWithoutNewSignature() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;
        (uint8 v, bytes32 r, bytes32 s) = _intentSig(amount, deadline, 0, fee, address(0));
        (uint8 pv, bytes32 pr, bytes32 ps) = _permitSig(amount + fee, deadline);

        vm.prank(relayer);
        ep.depositToIntentWithPermit(
            user, address(token), amount, amount + fee, intentAddr, deadline, 0, fee, address(0), pv, pr, ps, v, r, s
        );
        assertEq(token.allowance(user, address(ep)), fee, "leftover allowance == unpaid fee");
        assertEq(token.balanceOf(user), 1_000e6 - amount, "fee not taken");

        vm.prank(attacker);
        vm.expectRevert(TrailsIntentEntrypoint.InvalidIntentSignature.selector);
        ep.depositToIntent(user, address(token), fee, attacker, deadline, 1, 0, address(0), v, r, s);
    }
}
