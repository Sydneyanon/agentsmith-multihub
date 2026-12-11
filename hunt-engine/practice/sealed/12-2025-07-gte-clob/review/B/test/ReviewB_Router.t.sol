// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.0;

import "test/router/utils/RouterTestBase.t.sol";

/// B-01 (router part): executeRoute always uses FILL_OR_KILL with the previous hop's output as amount.
/// When a CLOB SELL hop follows a hop whose output is not a lot multiple (a CLOB BUY hop net of taker fee,
/// or any UniV2 hop), the hop reverts FOKOrderNotFilled although the book has ample depth.
contract ReviewB_Router is RouterTestBase {
    ERC20Harness tokE;
    ERC20Harness tokF;
    ERC20Harness tokG;

    function _market(address base, address quote, uint256 lot) internal returns (address) {
        return clobManager.createMarket(
            base,
            quote,
            SettingsParams({
                owner: address(this),
                maxLimitsPerTx: 20,
                minLimitOrderAmountInBase: 0.01 ether,
                tickSize: 0.0001 ether,
                lotSizeInBase: lot
            })
        );
    }

    function _hop(address tokenOut) internal pure returns (bytes memory) {
        return bytes.concat(
            abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: tokenOut}))
        );
    }

    function _scenario(uint256 lot) internal returns (bool ok, bytes memory err, uint256 out) {
        tokE = new ERC20Harness("E", "E");
        tokF = new ERC20Harness("F", "F");
        tokG = new ERC20Harness("G", "G");
        address m1 = _market(address(tokE), address(tokF), lot); // base E / quote F
        address m2 = _market(address(tokE), address(tokG), lot); // base E / quote G

        // Deep liquidity from a maker: ask 100 E on m1, bid 100 E on m2, both at price 1
        _setupOrder(m1, Side.SELL, rite, 100 ether, 1 ether);
        _setupOrder(m2, Side.BUY, rite, 100 ether, 1 ether);

        // User deposits 10 F and routes F -> E (BUY on m1) -> G (SELL on m2)
        tokF.mint(jb, 10 ether);
        vm.startPrank(jb);
        tokF.approve(address(accountManager), 10 ether);
        accountManager.deposit(jb, address(tokF), 10 ether);
        bytes[] memory hops = new bytes[](2);
        hops[0] = _hop(address(tokE));
        hops[1] = _hop(address(tokG));
        (ok, err) = address(router).call(
            abi.encodeCall(GTERouter.executeRoute, (address(tokF), 10 ether, 0, block.timestamp + 1, hops))
        );
        vm.stopPrank();
        out = accountManager.getAccountBalance(jb, address(tokG));
    }

    function test_B01_routeClobBuyThenClobSellRevertsWithLotSize() external {
        (bool ok, bytes memory err, uint256 out) = _scenario(0.01 ether);
        assertFalse(ok, "route reverts");
        assertEq(bytes4(err), CLOB.FOKOrderNotFilled.selector, "second hop FOK fails on the sub-lot fee remainder");
        assertEq(out, 0);
    }

    function test_B01_control_sameRouteWorksWithLotSizeOne() external {
        (bool ok,, uint256 out) = _scenario(1);
        assertTrue(ok, "same route succeeds when lot size is 1");
        assertGt(out, 9.99 ether);
    }

    /// UniV2 output (arbitrary wei amount) followed by a CLOB SELL hop also reverts.
    function test_B01_routeUniThenClobSellReverts() external {
        tokE = new ERC20Harness("E", "E");
        tokG = new ERC20Harness("G", "G");
        address m2 = _market(address(tokE), address(tokG), 0.01 ether);
        _setupOrder(m2, Side.BUY, rite, 100 ether, 1 ether);

        // jb holds D in account; D -> E on uni (mock: out = 1.5x in), then E -> G on CLOB
        uint256 amountIn = 1.234567 ether; // uni out = 1.8518505 E, not a multiple of 0.01
        tokenD.mint(jb, amountIn);
        vm.startPrank(jb);
        tokenD.approve(address(accountManager), amountIn);
        accountManager.deposit(jb, address(tokenD), amountIn);
        address[] memory path = new address[](2);
        path[0] = address(tokenD);
        path[1] = address(tokE);
        bytes[] memory hops = new bytes[](2);
        hops[0] = bytes.concat(
            abi.encodePacked(uint8(GTERouter.HopType.UNI_V2_SWAP)),
            abi.encode(GTERouter.UniV2HopArgs({hopType: GTERouter.HopType.UNI_V2_SWAP, path: path}))
        );
        hops[1] = _hop(address(tokG));
        tokE.mint(address(uniV2Router), 100 ether);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(tokenD), amountIn, 0, block.timestamp + 1, hops);
        vm.stopPrank();
    }

    /// S: fallback() silently accepts any unknown selector and receive() traps ETH (no sweep)
    function test_BS_routerFallbackAndStuckEth() external {
        (bool ok,) = address(router).call(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertTrue(ok, "unknown selector succeeds as a no-op");
        vm.deal(jb, 1 ether);
        vm.prank(jb);
        (ok,) = address(router).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(address(router).balance, 1 ether, "ETH sits in router with no way out");
    }
}
