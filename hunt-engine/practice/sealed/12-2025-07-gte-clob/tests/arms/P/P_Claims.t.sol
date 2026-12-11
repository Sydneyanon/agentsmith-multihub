// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./PBase.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";

contract P_Claims is PBase {
    address alice = makeAddr("alice"); // honest maker
    address bob = makeAddr("bob"); // honest taker / victim
    address eve = makeAddr("eve"); // attacker (ordinary user, NOT max-limit exempt)

    function setUp() public {
        _deploy(1000);
    }

    // ---------------------------------------------------------------------------------------------
    // P-01: ZeroCostTrade check uses bitwise AND: `base != quote && base & quote == 0`.
    // A crossing limit order with non-zero base AND non-zero quote reverts when the two numbers share no bit.
    // ---------------------------------------------------------------------------------------------
    function test_P01_zeroCostTrade_bitwise_honestAmounts() public {
        // honest numbers: ask 1 ether @ 1.5214, bob limit-buys 0.1 ether @ 1.5214
        uint256 p = 1.5214 ether;
        _fund(alice, base, 1 ether);
        _limit(clob, alice, Side.SELL, p, 1 ether);
        uint256 b = 0.1 ether;
        uint256 q = b * p / 1e18; // 0.15214 ether, non-zero cost
        assertGt(q, 0);
        assertEq(b & q, 0, "no common bit");
        _fund(bob, quote, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: b, price: p, cancelTimestamp: 0, side: Side.BUY, clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
        });
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postLimitOrder(bob, a);
        // the very same trade as a fill order goes through and costs q > 0 quote
        ICLOB.PostFillOrderResult memory r = _fill(clob, bob, Side.BUY, p, b, true, ICLOB.FillOrderType.FILL_OR_KILL);
        assertEq(uint256(-r.quoteTokenAmountTraded), q);
        assertEq(uint256(r.baseTokenAmountTraded), b);
    }

    function test_P01_zeroCostTrade_bitwise_attackerBlocksCrossingLimitBuys() public {
        // eve places the best ask with an amount chosen so that amount & quote(amount) == 0
        uint256 p = 0.5 ether;
        uint256 m = 2 ** 53; // 0.009007 ether >= min 0.005 ether
        _fund(eve, base, m);
        _limit(clob, eve, Side.SELL, p, m);
        // honest deeper ask above bob's limit price
        _fund(alice, base, 10 ether);
        _limit(clob, alice, Side.SELL, 0.6 ether, 10 ether);
        // bob: limit buy 1 ether @ 0.5 -> crosses eve's ask (fills 2^53 base for 2^52 quote), posts the rest
        _fund(bob, quote, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: 1 ether, price: p, cancelTimestamp: 0, side: Side.BUY, clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
        });
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postLimitOrder(bob, a);
        // any amount bob picks reverts while eve's ask is the only crossable order (base received == m)
        a.amountInBase = 0.3 ether;
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postLimitOrder(bob, a);
        assertEq(clob.getNumAsks(), 2, "eve's ask is never taken by limit orders");
    }

    // ---------------------------------------------------------------------------------------------
    // P-02: maxNumLimitsPerSide cap is lost forever once the worst level holds 2+ orders.
    // ---------------------------------------------------------------------------------------------
    function test_P02_maxLevelsPerSide_capBypassed() public {
        _deploy(3); // fresh system, cap = 3 price levels per side
        _fund(alice, base, 100 ether);
        _fund(eve, base, 100 ether);
        _limit(clob, alice, Side.SELL, 10 ether, 1 ether); // worst level, honest order
        _limit(clob, eve, Side.SELL, 10 ether, MIN_AMT); // eve joins worst level (tail)
        _limit(clob, eve, Side.SELL, 9 ether, MIN_AMT);
        _limit(clob, eve, Side.SELL, 8 ether, MIN_AMT);
        assertEq(_askLevels(clob), 3, "book full");
        // new better level: evicts only eve's tail order at 10; level 10 survives -> 4 levels
        _limit(clob, eve, Side.SELL, 7 ether, MIN_AMT);
        assertEq(_askLevels(clob), 4, "cap exceeded");
        // from now on size != max, the check `size == max` never fires again: no eviction, no revert
        for (uint256 i = 0; i < 10; i++) {
            _limit(clob, eve, Side.SELL, 11 ether + i * 1 ether, MIN_AMT); // even WORSE than the worst level
        }
        assertEq(_askLevels(clob), 14, "unbounded levels (cap 3)");
        assertEq(clob.getLimit(10 ether, Side.SELL).numOrders, 1, "alice still at 10");
    }

    function test_P02_seen_unneededEviction_and_equalWorstReverts() public {
        _deploy(3);
        _fund(alice, base, 100 ether);
        _fund(eve, base, 100 ether);
        _limit(clob, alice, Side.SELL, 10 ether, 1 ether);
        _limit(clob, eve, Side.SELL, 9 ether, MIN_AMT);
        _limit(clob, eve, Side.SELL, 8 ether, MIN_AMT);
        // joining the existing worst level would add no level, yet it reverts
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: MIN_AMT, price: 10 ether, cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
        });
        vm.prank(eve);
        vm.expectRevert(CLOB.MaxOrdersInBookPostNotCompetitive.selector);
        clob.postLimitOrder(eve, a);
        // joining an existing middle level adds no level, but alice's order at the worst level is still evicted
        uint256 before = _bal(alice, base);
        _limit(clob, eve, Side.SELL, 9 ether, MIN_AMT);
        assertEq(clob.getNumAsks(), 3);
        assertEq(_bal(alice, base) - before, 1 ether, "alice evicted though no new level was needed");
        assertEq(_askLevels(clob), 2);
    }

    // ---------------------------------------------------------------------------------------------
    // P-03: FOK base-denominated fill reverts when only lot-rounding dust is left (README: should not revert);
    // the router's SELL hop always uses amountIsBase + FOK, so a multi-hop route into a lot-sized market reverts.
    // ---------------------------------------------------------------------------------------------
    function test_P03_FOK_reverts_on_lot_dust_direct() public {
        CLOB lotClob = CLOB(_market(address(base), address(new ERC20Harness("Q2", "Q2")), 0.001 ether));
        ERC20Harness q2 = ERC20Harness(lotClob.getQuoteToken());
        _fund(alice, base, 10 ether);
        _limit(lotClob, alice, Side.SELL, 1 ether, 10 ether);
        _fund(bob, q2, 20 ether);
        // 1.0005 ether: 1000 lots + half a lot of dust; 10 ether of liquidity at the price
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: 1.0005 ether, priceLimit: 1 ether, side: Side.BUY, amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
        });
        vm.prank(bob);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        lotClob.postFillOrder(bob, a);
        // IOC shows only the 0.0005 dust is unfilled
        ICLOB.PostFillOrderResult memory r = _fill(lotClob, bob, Side.BUY, 1 ether, 1.0005 ether, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(uint256(r.baseTokenAmountTraded), 1 ether);
    }

    function test_P03_router_twoHop_into_lot_market_reverts() public {
        ERC20Harness q2 = new ERC20Harness("Q2", "Q2");
        CLOB m1 = clob; // base/quote, lot 1
        CLOB m2 = CLOB(_market(address(base), address(q2), 0.001 ether)); // base/q2, lot 0.001
        // deep liquidity on both books
        _fund(alice, base, 100 ether);
        _limit(m1, alice, Side.SELL, 1 ether, 100 ether);
        _fund(alice, q2, 100 ether);
        _limit(m2, alice, Side.BUY, 1 ether, 50 ether);
        // bob routes 1 ether quote -> base (m1, BUY) -> q2 (m2, SELL)
        _fund(bob, quote, 1 ether);
        bytes[] memory hops = new bytes[](2);
        hops[0] = bytes.concat(abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(base)})));
        hops[1] = bytes.concat(abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(q2)})));
        // hop 1 output = 1 ether - 0.05% taker fee = 0.9995 ether = 999.5 lots -> hop 2 FOK reverts
        vm.prank(bob);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(quote), 1 ether, 0, block.timestamp, hops);
        // the single hop alone works and shows the non-lot-multiple output
        bytes[] memory one = new bytes[](1);
        one[0] = hops[0];
        vm.prank(bob);
        (uint256 out,) = router.executeRoute(address(quote), 1 ether, 0, block.timestamp, one);
        assertEq(out, 0.9995 ether);
        assertTrue(out % 0.001 ether != 0);
    }

    // ---------------------------------------------------------------------------------------------
    // P-04: minLimitOrderAmountInBase bypass: a self-fill leaves a 1-wei order resting on the book.
    // natspec (CLOB.setMinLimitOrderAmountInBase): "Reducing an order below this amount will cause the order to get cancelled"
    // ---------------------------------------------------------------------------------------------
    function test_P04_minAmount_bypass_dust_orders() public {
        assertFalse(mgr.getMaxLimitExempt(eve));
        _fund(eve, base, 10 * MIN_AMT);
        _fund(eve, quote, 1 ether);
        uint256 q0 = _bal(eve, quote);
        uint256 b0 = _bal(eve, base);
        for (uint256 i = 0; i < 10; i++) {
            uint256 p = 2 ether - i * TICK; // descending so each self-fill only meets its own order
            ICLOB.PostLimitOrderResult memory r = _limit(clob, eve, Side.SELL, p, MIN_AMT);
            // self-fill all but 1 wei
            _fill(clob, eve, Side.BUY, p, MIN_AMT - 1, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
            Order memory o = clob.getOrder(r.orderId);
            assertEq(o.amount, 1, "1 wei order rests on the book");
            assertLt(o.amount, MIN_AMT);
        }
        assertEq(clob.getNumAsks(), 10);
        assertEq(_askLevels(clob), 10, "10 dust price levels");
        // cost to eve: only fees (+ the 10 wei of base still on the book)
        uint256 costQuote = q0 - _bal(eve, quote);
        uint256 costBase = b0 - _bal(eve, base);
        emit log_named_uint("eve quote spent (maker+taker fees)", costQuote);
        emit log_named_uint("eve base spent", costBase);
        assertLt(costQuote, 0.0001 ether);
        // the owner cannot amend a dust order below min either (reverts, does not cancel)
        ICLOB.AmendArgs memory am_ = ICLOB.AmendArgs({orderId: 0, amountInBase: 1, price: 1 ether, cancelTimestamp: 0,
            side: Side.SELL, limitOrderType: ICLOB.LimitOrderType.POST_ONLY});
        (, uint256 ask) = clob.getTOB();
        am_.orderId = clob.getLimit(ask, Side.SELL).headOrder.unwrap();
        vm.prank(eve);
        vm.expectRevert(CLOB.AmendInvalid.selector);
        clob.amend(eve, am_);
    }

    // ---------------------------------------------------------------------------------------------
    // P-05: README Token Balance invariant (AM balance == fees + balances + open orders) breaks on a partially
    // filled bid: floor(q(b)) + floor(q(A-b)) < floor(q(A)); 1 wei quote stays in AM with OI > 0 and no orders.
    // ---------------------------------------------------------------------------------------------
    function test_P05_tokenBalanceInvariant_bidPartialFill() public {
        uint256 p = 3 * TICK; // 0.0003
        uint256 A = 5e15 + 6666;
        uint256 b = 1e15 + 3333;
        _fund(alice, quote, 1 ether);
        ICLOB.PostLimitOrderResult memory r = _limit(clob, alice, Side.BUY, p, A);
        _fund(bob, base, 1 ether);
        _fill(clob, bob, Side.SELL, p, b, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        vm.prank(alice);
        clob.cancel(alice, ICLOB.CancelArgs(ids));
        assertEq(clob.getNumBids(), 0);
        (uint256 quoteOi,) = clob.getOpenInterest();
        assertEq(quoteOi, 1, "quote OI left with no orders");
        uint256 held = quote.balanceOf(address(am));
        uint256 owed = _bal(alice, quote) + _bal(bob, quote) + am.getUnclaimedFees(address(quote));
        assertEq(held - owed, 1, "1 wei quote in AM owned by nobody");
    }
}
