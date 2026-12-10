// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {TrailsIntentEntrypoint} from "src/TrailsIntentEntrypoint.sol";

contract P1PermitToken is ERC20, ERC20Permit {
    constructor() ERC20("USD Coin", "USDC") ERC20Permit("USD Coin") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

/// 1% fee-on-transfer token (out-of-scope external).
contract P1FotToken is ERC20 {
    constructor() ERC20("FOT", "FOT") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}

contract P1EntrypointTest is Test {
    TrailsIntentEntrypoint ep;
    P1PermitToken token;
    uint256 userPk = 0xA11CE;
    address user;
    address intentAddr = address(0x1117);
    address feeCollector = address(0xFEE);
    address attacker = address(0xBAD);
    address relayer = address(0x4E1);

    event IntentDeposit(address indexed user, address indexed intentAddress, uint256 amount);

    bytes32 constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    function setUp() public {
        ep = new TrailsIntentEntrypoint();
        token = new P1PermitToken();
        user = vm.addr(userPk);
        token.mint(user, 1_000e6);
    }

    function _intentSig(address tok, uint256 amount, uint256 deadline, uint256 nonce, uint256 fee, address collector)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                ep.TRAILS_INTENT_TYPEHASH(), user, tok, amount, intentAddr, deadline, block.chainid, nonce, fee, collector
            )
        );
        (v, r, s) = vm.sign(userPk, keccak256(abi.encodePacked("\x19\x01", ep.DOMAIN_SEPARATOR(), structHash)));
    }

    function _permitSig(uint256 value, uint256 deadline) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 structHash =
            keccak256(abi.encode(PERMIT_TYPEHASH, user, address(ep), value, token.nonces(user), deadline));
        (v, r, s) = vm.sign(userPk, keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash)));
    }

    // ================================================================== A-S05
    /// feeAmount > 0 with feeCollector == 0: both deposit paths succeed and the signed fee is silently not
    /// charged (no revert, no FeePaid); in the permit path the unpaid fee is left as an allowance.
    function test_AS05_zeroCollector_feeSilentlySkipped() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;

        vm.prank(user);
        token.approve(address(ep), amount + fee);
        (uint8 v, bytes32 r, bytes32 s) = _intentSig(address(token), amount, deadline, 0, fee, address(0));
        vm.prank(relayer);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, fee, address(0), v, r, s);
        assertEq(token.balanceOf(intentAddr), amount);
        assertEq(token.balanceOf(user), 1_000e6 - amount, "fee not charged");
        assertEq(token.allowance(user, address(ep)), fee, "leftover allowance == fee");

        (v, r, s) = _intentSig(address(token), amount, deadline, 1, fee, address(0));
        (uint8 pv, bytes32 pr, bytes32 ps) = _permitSig(amount + fee, deadline);
        vm.prank(relayer);
        ep.depositToIntentWithPermit(
            user, address(token), amount, amount + fee, intentAddr, deadline, 1, fee, address(0), pv, pr, ps, v, r, s
        );
        assertEq(token.balanceOf(user), 1_000e6 - 2 * amount, "fee not charged (permit path)");
        assertEq(token.allowance(user, address(ep)), fee);
    }

    // ================================================================== A-S06
    /// amount + feeAmount wraps inside `unchecked`, so PermitAmountMismatch is bypassed, but permit() sets the
    /// allowance to the (smaller) wrapped value and safeTransferFrom(amount) reverts: no deposit, no fee move.
    function test_AS06_uncheckedSumWraps_butTransferReverts() public {
        uint256 amount = 100e6;
        uint256 fee = type(uint256).max - 49; // amount + fee == amount - 50 (mod 2^256)
        uint256 permitAmount;
        unchecked {
            permitAmount = amount + fee;
        }
        assertEq(permitAmount, amount - 50);
        uint256 deadline = block.timestamp + 1 days;

        // a pre-existing max allowance does not help: permit() overwrites it
        vm.prank(user);
        token.approve(address(ep), type(uint256).max);

        address[2] memory cols = [address(0), feeCollector];
        for (uint256 i = 0; i < 2; i++) {
            (uint8 v, bytes32 r, bytes32 s) = _intentSig(address(token), amount, deadline, 0, fee, cols[i]);
            (uint8 pv, bytes32 pr, bytes32 ps) = _permitSig(permitAmount, deadline);
            vm.prank(relayer);
            vm.expectRevert(
                abi.encodeWithSignature(
                    "ERC20InsufficientAllowance(address,uint256,uint256)", address(ep), permitAmount, amount
                )
            );
            ep.depositToIntentWithPermit(
                user, address(token), amount, permitAmount, intentAddr, deadline, 0, fee, cols[i], pv, pr, ps, v, r, s
            );
        }
        assertEq(token.balanceOf(user), 1_000e6);
        assertEq(ep.nonces(user), 0);
    }

    // ================================================================== B-S04
    /// Fee-on-transfer token: depositToIntent emits IntentDeposit(amount) while the intent address receives
    /// amount - 1%; the fee collector also receives 1% less than the signed fee.
    function test_BS04_feeOnTransfer_underDelivers_eventOverstates() public {
        P1FotToken fot = new P1FotToken();
        fot.mint(user, 1_000e6);
        uint256 amount = 100e6;
        uint256 fee = 10e6;
        uint256 deadline = block.timestamp + 1 days;
        vm.prank(user);
        fot.approve(address(ep), amount + fee);
        (uint8 v, bytes32 r, bytes32 s) = _intentSig(address(fot), amount, deadline, 0, fee, feeCollector);

        vm.expectEmit(true, true, false, true, address(ep));
        emit IntentDeposit(user, intentAddr, amount);
        vm.prank(relayer);
        ep.depositToIntent(user, address(fot), amount, intentAddr, deadline, 0, fee, feeCollector, v, r, s);

        assertEq(fot.balanceOf(intentAddr), 99e6, "intent got 1e6 less than the emitted amount");
        assertEq(fot.balanceOf(feeCollector), 9.9e6, "collector got less than signed fee");
        assertEq(fot.balanceOf(user), 1_000e6 - amount - fee, "user debited the full amount + fee");
    }

    // ================================================================== B-S05
    /// Anyone who sees the pending tx submits the permit first; depositToIntentWithPermit then reverts.
    /// Recoverable: the intent is not consumed and depositToIntent completes it with the allowance now set.
    function test_BS05_permitFrontRun_revertsDeposit() public {
        uint256 amount = 100e6;
        uint256 fee = 1e6;
        uint256 deadline = block.timestamp + 1 days;
        (uint8 v, bytes32 r, bytes32 s) = _intentSig(address(token), amount, deadline, 0, fee, feeCollector);
        (uint8 pv, bytes32 pr, bytes32 ps) = _permitSig(amount + fee, deadline);

        vm.prank(attacker);
        token.permit(user, address(ep), amount + fee, deadline, pv, pr, ps);

        vm.prank(relayer);
        vm.expectRevert(); // ERC2612InvalidSigner (nonce already used)
        ep.depositToIntentWithPermit(
            user, address(token), amount, amount + fee, intentAddr, deadline, 0, fee, feeCollector, pv, pr, ps, v, r, s
        );
        assertEq(ep.nonces(user), 0);
        assertEq(token.balanceOf(intentAddr), 0, "deposit did not happen");

        vm.prank(relayer);
        ep.depositToIntent(user, address(token), amount, intentAddr, deadline, 0, fee, feeCollector, v, r, s);
        assertEq(token.balanceOf(intentAddr), amount, "recoverable via depositToIntent");
    }
}
