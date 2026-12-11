// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.0;

// Strengthening batch M2 (router items). Real GTERouter / AccountManager / CLOBManager / CLOB from RouterTestBase,
// real Permit2 (DeployPermit2). Only ERC20 harness tokens are test doubles. No vm.store, no admin calls after setUp.

import "test/router/utils/RouterTestBase.t.sol";

contract StrengthenM2_Router is RouterTestBase {
    uint256 constant MIN = 0.005 ether;
    uint256 constant TICK = 0.0001 ether;

    function _dep(address user, ERC20Harness t, uint256 amt) internal {
        t.mint(user, amt);
        vm.startPrank(user);
        t.approve(address(accountManager), amt);
        accountManager.deposit(user, address(t), amt);
        vm.stopPrank();
    }

    function _ask(address user, uint256 amt, uint256 price, ICLOB.LimitOrderType t) internal {
        vm.prank(user);
        ICLOB(abCLOB).postLimitOrder(
            user,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.SELL,
                clientOrderId: 0,
                limitOrderType: t
            })
        );
    }

    // -------------------------------------------------------------------------------------------------
    // B-S12 strengthen: after the permit front-run, can the user still deposit, and can anyone take funds?
    // -------------------------------------------------------------------------------------------------
    function test_RM2_BS12_frontRunIsBypassedNoLoss() external {
        uint160 amount = 1 ether;
        tokenA.mint(jb, amount);
        vm.prank(jb);
        tokenA.approve(address(permit2), type(uint256).max);
        IAllowanceTransfer.PermitSingle memory ps =
            _defaultERC20PermitAllowance(address(tokenA), amount, uint48(block.timestamp + 1000), 0);
        bytes memory sig = _getPermitSignature(ps, jbKey, permit2.DOMAIN_SEPARATOR());

        address attacker = makeAddr("attackerM2R");
        vm.prank(attacker);
        permit2.permit(jb, ps, sig); // front-run

        // the grief: the user's own call with that signature reverts
        vm.prank(jb);
        vm.expectRevert();
        router.spotDepositPermit2(address(tokenA), amount, ps, sig);

        // the front-run only installed the allowance the user asked for (spender = router), nothing else
        (uint160 allowed,, uint48 nonce) = permit2.allowance(jb, address(tokenA), address(router));
        assertEq(allowed, amount, "router allowance = exactly the signed amount");
        assertEq(nonce, 1);

        // the attacker cannot use it: permit2 only lets the spender (router) pull, and the router pulls only
        // from msg.sender
        vm.prank(attacker);
        vm.expectRevert();
        permit2.transferFrom(jb, attacker, amount, address(tokenA));
        vm.prank(attacker);
        vm.expectRevert(); // attacker has no tokens/allowance of its own; cannot redirect jb's
        router.spotDepositPermit2(address(tokenA), amount, ps, sig);
        assertEq(tokenA.balanceOf(jb), amount, "jb's tokens untouched");

        uint256 snap = vm.snapshotState();

        // route 1: sign a fresh permit (nonce 1) and deposit through the same router function
        IAllowanceTransfer.PermitSingle memory ps1 =
            _defaultERC20PermitAllowance(address(tokenA), amount, uint48(block.timestamp + 1000), 1);
        bytes memory sig1 = _getPermitSignature(ps1, jbKey, permit2.DOMAIN_SEPARATOR());
        vm.prank(jb);
        router.spotDepositPermit2(address(tokenA), amount, ps1, sig1);
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), amount, "route 1: deposit credited 1 ether");
        assertEq(tokenA.balanceOf(jb), 0);

        vm.revertToState(snap);

        // route 2 (no signature, nothing to front-run): approve the AccountManager and deposit via the router
        vm.startPrank(jb);
        tokenA.approve(address(accountManager), amount);
        router.spotDeposit(address(tokenA), amount, false);
        vm.stopPrank();
        assertEq(accountManager.getAccountBalance(jb, address(tokenA)), amount, "route 2: deposit credited 1 ether");
        assertEq(tokenA.balanceOf(jb), 0);
        assertEq(tokenA.balanceOf(attacker), 0, "attacker gained 0");
    }

    // -------------------------------------------------------------------------------------------------
    // D-S05 strengthen: the router's only hard-coded max-priceLimit caller is the CLOB_FILL BUY hop. It uses
    // QUOTE mode (amountIsBase = side == SELL -> false for BUY), where the extreme ask yields base 0 and the loop
    // breaks, so it does not Panic.
    // -------------------------------------------------------------------------------------------------
    function test_RM2_DS05_routerBuyHopNotBlockedByExtremeAsk() external {
        address honest = makeAddr("honestM2R");
        address attacker = makeAddr("attackerM2R");
        address victim = makeAddr("victimM2R");
        // abCLOB: quote = tokenA, base = tokenB
        _dep(honest, tokenB, 1 ether);
        _ask(honest, 1 ether, 0.9 ether, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _dep(attacker, tokenB, MIN);
        uint256 extreme = (type(uint256).max / TICK) * TICK;
        _ask(attacker, MIN, extreme, ICLOB.LimitOrderType.POST_ONLY);
        assertEq(ICLOB(abCLOB).getNumAsks(), 2, "extreme ask rests");

        _dep(victim, tokenA, 10 ether);

        // sanity: the extreme ask does block a direct base-mode IOC buy with max priceLimit (the original claim)
        vm.prank(victim);
        (bool ok, bytes memory ret) = abCLOB.call(
            abi.encodeCall(
                ICLOB.postFillOrder,
                (
                    victim,
                    ICLOB.PostFillOrderArgs({
                        amount: 2 ether,
                        priceLimit: type(uint256).max,
                        side: Side.BUY,
                        amountIsBase: true,
                        fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
                    })
                )
            )
        );
        assertFalse(ok);
        assertEq(bytes4(ret), bytes4(keccak256("Panic(uint256)")), "direct base-mode max-limit buy panics");

        // router BUY hop (FOK, quote mode, priceLimit = max): spend 0.45 ether quote -> 0.5 base
        GTERouter.ClobHopArgs memory h = GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(tokenB)});
        bytes[] memory hs = new bytes[](1);
        hs[0] = bytes.concat(abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)), abi.encode(h));
        vm.prank(victim);
        (uint256 out, address tokOut) = router.executeRoute(address(tokenA), 0.45 ether, 0, block.timestamp + 1, hs);
        assertEq(tokOut, address(tokenB));
        assertEq(out, 0.5 ether - 0.5 ether * TAKER_FEE_RATE / 10_000_000, "router hop filled 0.5 base below the extreme ask");
        assertEq(accountManager.getAccountBalance(victim, address(tokenB)), out);

        // a router hop that needs MORE than the real depth (0.45 quote left at 0.9 -> 0.5 base) reaches the
        // extreme ask: base(quote) at that price is 0, loop breaks, FOK reverts FOKOrderNotFilled (no Panic);
        // the same request with no extreme ask would also fail FOK for lack of depth.
        vm.prank(victim);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(tokenA), 1 ether, 0, block.timestamp + 1, hs);

        // and a router BUY hop that exactly takes the rest of the real depth still succeeds
        vm.prank(victim);
        (out,) = router.executeRoute(address(tokenA), 0.45 ether, 0, block.timestamp + 1, hs);
        assertEq(out, 0.5 ether - 0.5 ether * TAKER_FEE_RATE / 10_000_000, "second 0.5 base filled, extreme ask still resting");
        assertEq(ICLOB(abCLOB).getNumAsks(), 1, "only the extreme ask remains");

        // the SELL hop is base mode with priceLimit 0 against BIDS; a near-2^256 bid cannot even be posted
        // (locking its quote = getQuoteTokenAmount(price, MIN) overflows), so no mirror blocker exists
        _dep(attacker, tokenA, 100 ether);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        ICLOB(abCLOB).postLimitOrder(
            attacker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: MIN,
                price: extreme - TICK,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
    }
}
