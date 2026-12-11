// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.0;

import "test/router/utils/RouterTestBase.t.sol";

contract ProverP2_Router is RouterTestBase {
    // B-S05 (replay of B test_BS_routerFallbackAndStuckEth) --------------------------------------
    function test_P2_BS05_routerFallbackAndStuckEth() external {
        (bool ok,) = address(router).call(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertTrue(ok, "unknown selector succeeds as a no-op");
        vm.deal(jb, 1 ether);
        uint256 jbBefore = jb.balance;
        uint256 routerBefore = address(router).balance;
        vm.prank(jb);
        (ok,) = address(router).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(address(router).balance, 1 ether, "ETH sits in router with no way out");
        // harm in numbers: jb loses 1 ether (100% of what it sent), the router holds exactly that
        assertEq(jbBefore - jb.balance, 1 ether, "jb's ETH down by 1 ether");
        assertEq(address(router).balance - routerBefore, 1 ether, "router up by the same 1 ether");
        // every public way out fails for an ordinary user:
        // (1) wrapSpotDeposit only wraps msg.value, never the router's own ETH
        vm.prank(jb);
        router.wrapSpotDeposit{value: 0}();
        assertEq(accountManager.getAccountBalance(jb, address(weth)), 0, "wrapSpotDeposit credits jb 0 WETH");
        assertEq(address(router).balance, 1 ether, "still 1 ether after wrapSpotDeposit");
        // (2) any other selector hits the empty fallback and moves nothing
        vm.prank(jb);
        (ok,) = address(router).call(abi.encodeWithSignature("sweep(address)", jb));
        assertTrue(ok, "unknown 'sweep' is a silent no-op");
        assertEq(address(router).balance, 1 ether, "still 1 ether after a sweep-like call");
        assertEq(jb.balance, 0, "jb got nothing back");
        // (3) the router has no other payable or ETH-sending function (only weth.deposit{value: msg.value})
    }

    // B-S12 -------------------------------------------------------------------------------------
    function test_P2_BS12_permitFrontRunRevertsDeposit() external {
        uint160 amount = 1 ether;
        tokenA.mint(jb, amount);
        vm.prank(jb);
        tokenA.approve(address(permit2), type(uint256).max);
        IAllowanceTransfer.PermitSingle memory ps =
            _defaultERC20PermitAllowance(address(tokenA), amount, uint48(block.timestamp + 1000), 0);
        bytes memory sig = _getPermitSignature(ps, jbKey, permit2.DOMAIN_SEPARATOR());

        // attacker copies the signature from the mempool and submits it to permit2 directly
        address attacker = makeAddr("attackerP2R");
        vm.prank(attacker);
        permit2.permit(jb, ps, sig);

        uint256 before = accountManager.getAccountBalance(jb, address(tokenA));
        vm.prank(jb);
        vm.expectRevert();
        router.spotDepositPermit2(address(tokenA), amount, ps, sig);
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), before, "deposit did not happen");
        assertEq(tokenA.balanceOf(jb), amount, "user tokens untouched (no loss)");
    }
}
