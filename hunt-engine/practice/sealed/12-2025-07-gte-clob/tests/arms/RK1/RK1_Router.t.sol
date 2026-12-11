// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {RouterTestBase} from "test/router/utils/RouterTestBase.t.sol";
import {IAllowanceTransfer} from "@permit2/interfaces/IAllowanceTransfer.sol";
import {IEIP712} from "@permit2/interfaces/IEIP712.sol";

/// Router-wired deployment (AccountManager knows the real router)
contract RK1RouterTest is RouterTestBase {
    function _permit(uint48 nonce) internal view returns (IAllowanceTransfer.PermitSingle memory ps, bytes memory sig) {
        ps = IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: address(tokenA),
                amount: uint160(1 ether),
                expiration: uint48(block.timestamp + 1 days),
                nonce: nonce
            }),
            spender: address(router),
            sigDeadline: block.timestamp + 1 days
        });
        bytes32 h = keccak256(
            abi.encode(
                _PERMIT_SINGLE_TYPEHASH, keccak256(abi.encode(_PERMIT_DETAILS_TYPEHASH, ps.details)), ps.spender, ps.sigDeadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", IEIP712(address(permit2)).DOMAIN_SEPARATOR(), h));
        (uint8 v, bytes32 r, bytes32 s_) = vm.sign(jbKey, digest);
        sig = abi.encodePacked(r, s_, v);
    }

    /// K-S10: after the front-run the user is not stopped: the same tokens are deposited through the direct
    /// deposit path (which the griefer cannot touch) and through a fresh permit2 signature; nothing is lost.
    function test_KS10_userDepositsAfterFrontrun() external {
        tokenA.mint(jb, 10 ether);
        vm.prank(jb);
        tokenA.approve(address(permit2), type(uint256).max);
        (IAllowanceTransfer.PermitSingle memory ps, bytes memory sig) = _permit(0);

        address griefer = makeAddr("griefer");
        vm.prank(griefer);
        permit2.permit(jb, ps, sig);
        vm.prank(jb);
        vm.expectRevert(bytes4(keccak256("InvalidNonce()")));
        router.spotDepositPermit2(address(tokenA), uint160(1 ether), ps, sig);

        // route 1: direct deposit (no signature to front-run)
        vm.startPrank(jb);
        tokenA.approve(address(accountManager), 1 ether);
        accountManager.deposit(jb, address(tokenA), 1 ether);
        vm.stopPrank();
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), 1 ether, "direct deposit works");

        // route 2: router deposit with a plain ERC20 approval
        vm.startPrank(jb);
        tokenA.approve(address(router), 1 ether);
        router.spotDeposit(address(tokenA), 1 ether, true);
        vm.stopPrank();
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), 2 ether, "router deposit works");

        // route 3: fresh permit (nonce 1) not front-run
        (ps, sig) = _permit(1);
        vm.prank(jb);
        router.spotDepositPermit2(address(tokenA), uint160(1 ether), ps, sig);
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), 3 ether, "new permit deposit works");

        assertEq(tokenA.balanceOf(jb) + accountManager.getAccountBalance(jb, address(tokenA)), 10 ether, "nothing lost");
        assertEq(tokenA.balanceOf(griefer), 0);
    }
}
