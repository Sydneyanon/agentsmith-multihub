// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.0;

import "test/router/utils/RouterTestBase.t.sol";

// B-S05 strengthen: does any in-scope router flow (not a direct ETH transfer) leave a user's ETH in the router?
contract StrengthenM1_Router is RouterTestBase {
    function test_RM1_BS05_noRouterFlowStrandsEth() external {
        vm.deal(jb, 3 ether);
        // (1) the only payable entry point wraps and credits the full msg.value
        vm.prank(jb);
        router.wrapSpotDeposit{value: 1 ether}();
        assertEq(address(router).balance, 0, "wrapSpotDeposit leaves 0 ETH in the router");
        assertEq(weth.balanceOf(address(router)), 0, "and 0 WETH");
        assertEq(accountManager.getAccountBalance(jb, address(weth)), 1 ether, "user credited 1 ether WETH");

        // (2) ETH attached to any non-payable router function reverts (ETH returned to sender)
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: 1, priceLimit: type(uint256).max, side: Side.BUY, amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        vm.prank(jb);
        (bool ok,) = address(router).call{value: 1 ether}(abi.encodeCall(router.clobPostFillOrder, (ICLOB(abCLOB), f)));
        assertFalse(ok, "non-payable router function with ETH reverts");
        vm.prank(jb);
        (ok,) = address(router).call{value: 1 ether}(abi.encodeWithSignature("spotDeposit(address,uint256,bool)", address(tokenA), 0, false));
        assertFalse(ok, "spotDeposit with ETH reverts");

        // (3) the fallback is non-payable: an unknown selector WITH ETH reverts (only empty-calldata sends reach receive)
        vm.prank(jb);
        (ok,) = address(router).call{value: 1 ether}(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertFalse(ok, "unknown selector + ETH reverts");
        assertEq(address(router).balance, 0, "router holds 0 ETH after every flow");
        assertEq(jb.balance, 2 ether, "jb kept the 2 ether of failed calls");
    }
}
