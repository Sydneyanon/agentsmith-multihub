// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {RouterTestBase} from "test/router/utils/RouterTestBase.t.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side} from "contracts/clob/types/Order.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {IAllowanceTransfer} from "@permit2/interfaces/IAllowanceTransfer.sol";
import {IEIP712} from "@permit2/interfaces/IEIP712.sol";

/// Router-wired deployment (CLOB/AM know the real router address)
contract PKRouterTest is RouterTestBase {
    uint256 constant MINAMT = 0.005 ether;

    function _fund(address user, address token, uint256 amt) internal {
        ERC20Harness(token).mint(user, amt);
        vm.startPrank(user);
        ERC20Harness(token).approve(address(accountManager), amt);
        accountManager.deposit(user, token, amt);
        vm.stopPrank();
    }

    function _ask(ICLOB c, address user, uint256 price, uint256 amt) internal {
        vm.prank(user);
        c.postLimitOrder(
            user,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.SELL,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
    }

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

    // ------------------------------------------------------------------ K-S10
    function test_PKS10_permitFrontrunGriefsDeposit() external {
        tokenA.mint(jb, 10 ether);
        vm.prank(jb);
        tokenA.approve(address(permit2), type(uint256).max);
        (IAllowanceTransfer.PermitSingle memory ps, bytes memory sig) = _permit(0);

        // control: without the front-run the deposit works
        uint256 snap = vm.snapshotState();
        vm.prank(jb);
        router.spotDepositPermit2(address(tokenA), uint160(1 ether), ps, sig);
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), 1 ether, "control deposit ok");
        vm.revertToState(snap);

        address griefer = makeAddr("griefer");
        vm.prank(griefer);
        permit2.permit(jb, ps, sig); // copied from the mempool
        vm.prank(jb);
        vm.expectRevert(bytes4(keccak256("InvalidNonce()")));
        router.spotDepositPermit2(address(tokenA), uint160(1 ether), ps, sig);
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), 0, "user deposit reverted");
        // allowance is in place: the user can still deposit through spotDeposit(fromRouter) path only with a router approval
        (uint160 allowed,,) = permit2.allowance(jb, address(tokenA), address(router));
        assertEq(allowed, 1 ether);
        // harm in numbers: none in amounts (availability only). The user's tokens stay in its own wallet
        assertEq(tokenA.balanceOf(jb), 10 ether, "user keeps all 10 ether: nothing moved, nothing lost");
        assertEq(tokenA.balanceOf(griefer), 0, "griefer gains nothing");
    }

    // ------------------------------------------------------------------ K-S14
    function test_PKS14_hugeAskRouterBuy() external {
        ICLOB c = ICLOB(abCLOB); // quote tokenA, base tokenB
        address attacker = makeAddr("attacker");
        address user = makeAddr("user");
        _fund(attacker, address(tokenB), 1 ether);
        _fund(user, address(tokenA), 100 ether);
        uint256 hugePrice = 1e70; // multiple of tick; 5e15 * 1e70 > 2**256
        _ask(c, attacker, hugePrice, MINAMT);
        (, uint256 bestAsk) = c.getTOB();
        assertEq(bestAsk, hugePrice);

        bytes[] memory hops = new bytes[](1);
        hops[0] = bytes.concat(
            abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(tokenB)}))
        );
        // router BUY hop (quote-denominated, priceLimit = max): reverts with ZeroCostTrade (base rounds to 0), no overflow
        vm.prank(user);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        router.executeRoute(address(tokenA), 1 ether, 0, block.timestamp + 1, hops);

        // with real liquidity in front, the huge ask does not interfere
        address mm = makeAddr("mm");
        _fund(mm, address(tokenB), 10 ether);
        _ask(c, mm, 1 ether, 5 ether);
        vm.prank(user);
        (uint256 out,) = router.executeRoute(address(tokenA), 1 ether, 0, block.timestamp + 1, hops);
        assertGt(out, 0.99 ether);

        // router hop larger than the real liquidity: FOK reverts (huge ask is skipped as 0-base)
        vm.prank(user);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(tokenA), 10 ether, 0, block.timestamp + 1, hops);

        // OTHER: a base-denominated direct BUY fill (priceLimit max) that reaches the huge ask panics on overflow
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        c.postFillOrder(
            user,
            ICLOB.PostFillOrderArgs({
                amount: 5 ether,
                priceLimit: type(uint256).max,
                side: Side.BUY,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            })
        );
    }
}
