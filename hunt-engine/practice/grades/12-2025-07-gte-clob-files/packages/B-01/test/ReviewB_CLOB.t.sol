// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {BookLib} from "contracts/clob/types/Book.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";

/// Helper that places limit orders for itself inside one call (one transaction),
/// so the per-transaction transient counter is exercised as it is on chain.
contract LimitPlacer {
    function place(CLOB c, uint256 n, uint256 startPrice, uint256 amount) external {
        for (uint256 i; i < n; ++i) {
            c.postLimitOrder(
                address(this),
                ICLOB.PostLimitOrderArgs({
                    amountInBase: amount,
                    price: startPrice + i * 0.0001 ether,
                    cancelTimestamp: 0,
                    side: Side.SELL,
                    clientOrderId: 0,
                    limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
                })
            );
        }
    }

    function placeThenCall(CLOB c, uint256 n, uint256 startPrice, uint256 amount, LimitPlacer other) external {
        this.place(c, n, startPrice, amount);
        other.place(c, 1, startPrice + 1 ether, amount);
    }
}

contract ReviewB_CLOB is PoCTestBase {
    uint256 constant TICK = 0.0001 ether;

    function _post(address who, Side side, uint256 amount, uint256 price, uint32 expiry, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory r)
    {
        vm.prank(who);
        r = clob.postLimitOrder(
            who,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amount,
                price: price,
                cancelTimestamp: expiry,
                side: side,
                clientOrderId: 0,
                limitOrderType: t
            })
        );
    }

    function _fund(address who, ERC20Harness token, uint256 amount) internal {
        token.mint(who, amount);
        vm.startPrank(who);
        token.approve(address(accountManager), amount);
        accountManager.deposit(who, address(token), amount);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------------
    // B-01 (direct part): FOK fill reverts when only the sub-lot remainder is unfilled
    // ---------------------------------------------------------------------
    function test_B01_fokRevertsOnSubLotRemainder() external {
        ERC20Harness q = new ERC20Harness("Q", "Q");
        ERC20Harness b = new ERC20Harness("B", "B");
        CLOB lotClob = CLOB(
            clobManager.createMarket(
                address(b),
                address(q),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 0.01 ether,
                    tickSize: TICK,
                    lotSizeInBase: 0.01 ether
                })
            )
        );
        address maker = makeAddr("makerB01");
        address taker = makeAddr("takerB01");
        _fund(maker, q, 100 ether);
        _fund(taker, b, 10 ether);

        // Deep bid: 10 base at price 1
        vm.prank(maker);
        lotClob.postLimitOrder(
            maker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 10 ether,
                price: 1 ether,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        );

        // Taker FOK sell of 1.005 base: book has 10 base of depth; only 0.005 (half a lot) can't be filled
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: 1.005 ether,
            priceLimit: 0,
            side: Side.SELL,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
        });
        vm.prank(taker);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        lotClob.postFillOrder(taker, a);

        // Same amount as IOC fills 1.00: the only unfilled part is the 0.005 dust the README says FOK should tolerate
        a.fillOrderType = ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL;
        vm.prank(taker);
        ICLOB.PostFillOrderResult memory r = lotClob.postFillOrder(taker, a);
        assertEq(uint256(-r.baseTokenAmountTraded), 1 ether, "IOC fills all but the sub-lot dust");
    }

    // ---------------------------------------------------------------------
    // B-02: maxNumLimitsPerSide cap stops being enforced once a level with >1 order is the worst level
    // ---------------------------------------------------------------------
    function test_B02_maxLimitsPerSideBypass() external {
        address mm = users[0];
        uint256 amount = 0.005 ether; // min order
        _fund(mm, quoteToken, 10_000 ether);

        uint256 worst = 100 * TICK;
        // Two orders at the worst level
        _post(mm, Side.BUY, amount, worst, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _post(mm, Side.BUY, amount, worst, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        // 999 more distinct levels -> 1000 levels = MAX_NUM_LIMITS_PER_SIDE
        for (uint256 i = 1; i < MAX_NUM_LIMITS_PER_SIDE; ++i) {
            _post(mm, Side.BUY, amount, worst + i * TICK, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        }

        address attacker = makeAddr("attackerB02");
        _fund(attacker, quoteToken, 100 ether);

        // Control: while the cap is enforced, a bid below the worst level is rejected
        vm.prank(attacker);
        vm.expectRevert(CLOB.MaxOrdersInBookPostNotCompetitive.selector);
        clob.postLimitOrder(
            attacker,
            ICLOB.PostLimitOrderArgs(amount, 50 * TICK, 0, Side.BUY, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED)
        );

        // Step 1: attacker posts one better-priced bid on a NEW level: only the tail order of the worst
        // level is evicted, the worst level stays, so the tree now holds 1001 levels.
        _post(attacker, Side.BUY, amount, worst + MAX_NUM_LIMITS_PER_SIDE * TICK, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(clob.getLimit(worst, Side.BUY).numOrders, 1, "worst level survives with 1 order");

        // Step 2: from now on `size() == max` is false forever: bids BELOW the worst level are accepted,
        // nothing is evicted, and the number of levels grows without bound.
        uint256 bidsBefore = clob.getNumBids();
        for (uint256 p = 1; p <= 60; ++p) {
            _post(attacker, Side.BUY, amount, p * TICK, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        }
        assertEq(clob.getNumBids(), bidsBefore + 60, "60 new levels added, none evicted");
        // count levels by walking the tree from the best bid down
        uint256 levels;
        uint256 px = 100 * TICK + MAX_NUM_LIMITS_PER_SIDE * TICK; // best bid
        while (px != 0) {
            ++levels;
            px = clob.getNextSmallestPrice(px, Side.BUY);
        }
        assertEq(levels, MAX_NUM_LIMITS_PER_SIDE + 61, "bid levels exceed maxNumLimitsPerSide");
        assertGt(levels, MAX_NUM_LIMITS_PER_SIDE);
    }

    // ---------------------------------------------------------------------
    // B-03: amend on the same price/side ignores args.cancelTimestamp
    // ---------------------------------------------------------------------
    function test_B03_amendIgnoresCancelTimestamp() external {
        address maker = users[0];
        address taker = users[1];
        _fund(maker, baseToken, 2 ether);
        _fund(taker, quoteToken, 10 ether);

        ICLOB.PostLimitOrderResult memory r =
            _post(maker, Side.SELL, 2 ether, 1 ether, NEVER, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);

        // Maker reduces size AND sets the order to expire in 1 hour
        uint32 expiry = uint32(block.timestamp + 1 hours);
        vm.prank(maker);
        clob.amend(
            maker,
            ICLOB.AmendArgs({
                orderId: r.orderId,
                amountInBase: 1 ether,
                price: 1 ether,
                cancelTimestamp: expiry,
                side: Side.SELL,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        Order memory o = clob.getOrder(r.orderId);
        assertEq(o.amount, 1 ether, "amount was amended");
        assertEq(o.cancelTimestamp, 0, "cancelTimestamp NOT amended");

        // A day later (order should have expired 23h ago) the order is still filled
        vm.warp(block.timestamp + 1 days);
        // harm: the market has moved up; another ordinary maker now asks 1.2 (the next real ask)
        address market = makeAddr("marketB03");
        _fund(market, baseToken, 1 ether);
        _post(market, Side.SELL, 1 ether, 1.2 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        uint256 makerQuoteBefore = accountManager.getAccountBalance(maker, address(quoteToken));
        uint256 takerQuoteBefore = accountManager.getAccountBalance(taker, address(quoteToken));
        vm.prank(taker);
        ICLOB.PostFillOrderResult memory f = clob.postFillOrder(
            taker,
            ICLOB.PostFillOrderArgs({
                amount: 1 ether,
                priceLimit: 1 ether,
                side: Side.BUY,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
            })
        );
        assertEq(uint256(f.baseTokenAmountTraded), 1 ether, "expired-by-intent order was filled");
        assertGt(accountManager.getAccountBalance(maker, address(quoteToken)), makerQuoteBefore);
        assertEq(clob.getOrder(r.orderId).id.unwrap(), 0, "order consumed");

        // Amounts: maker's 1 base (meant to be expired, i.e. still the maker's) sold at the stale 1.0
        uint256 takerPaid = takerQuoteBefore - accountManager.getAccountBalance(taker, address(quoteToken));
        assertEq(takerPaid, 1 ether, "taker paid 1.0 quote for 1 base");
        assertEq(
            accountManager.getAccountBalance(maker, address(quoteToken)) - makerQuoteBefore,
            1 ether - getMakerFee(maker, 1 ether),
            "maker got 1.0 quote less maker fee for base the market prices at 1.2"
        );
        (, uint256 bestAsk) = clob.getTOB();
        assertEq(bestAsk, 1.2 ether, "next real ask is 1.2");
        uint256 marketValue = 1.2 ether;
        uint256 makerLoss = marketValue - takerPaid;
        assertEq(makerLoss, 0.2 ether, "maker loses 0.2 quote (+ maker fee) vs the market; taker gains the same");
        assertEq(makerLoss * 10_000 / marketValue, 1666, "16.66% of the order's market value");
    }

    // ---------------------------------------------------------------------
    // B-04: bitwise `&` in the ZeroCostTrade check reverts valid crossing limit orders
    // ---------------------------------------------------------------------
    function test_B04_zeroCostTradeBitwiseFalseRevert() external {
        address maker = users[0];
        address taker = users[1];
        uint256 price = 2 ether;
        uint256 s = 5_810_000_000_000_000; // 0.00581 base (>= min 0.005, lot 1)
        uint256 qAmt = s * price / 1e18; // 0.01162 quote
        assertTrue(s != qAmt && (s & qAmt) == 0, "precondition: disjoint bits");

        _fund(maker, baseToken, 1 ether);
        _fund(taker, quoteToken, 10 ether);
        _post(maker, Side.SELL, s, price, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);

        // Taker's GTC bid fully crosses the ask: base and quote both non-zero, yet it reverts
        vm.prank(taker);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postLimitOrder(
            taker, ICLOB.PostLimitOrderArgs(s, price, 0, Side.BUY, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED)
        );

        // The very same trade as a fill order (which uses `||`) succeeds
        vm.prank(taker);
        ICLOB.PostFillOrderResult memory f = clob.postFillOrder(
            taker, ICLOB.PostFillOrderArgs(s, price, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
        );
        assertEq(uint256(f.baseTokenAmountTraded), s);
        assertEq(uint256(-f.quoteTokenAmountTraded), qAmt);

        // and a 1-lot-larger GTC limit with overlapping bits also succeeds
        uint256 s2 = s + 10_000_000_000_000;
        _post(maker, Side.SELL, s2, price, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertTrue((s2 & (s2 * 2)) != 0);
        ICLOB.PostLimitOrderResult memory ok =
            _post(taker, Side.BUY, s2, price, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(uint256(ok.baseTokenAmountTraded), s2);
    }

    // ---------------------------------------------------------------------
    // Seen-list test attempts
    // ---------------------------------------------------------------------

    /// S: a partial self-fill leaves a resting order below minLimitOrderAmountInBase
    function test_BS_partialFillLeavesOrderBelowMin() external {
        address a = users[2];
        _fund(a, baseToken, 1 ether);
        _fund(a, quoteToken, 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _post(a, Side.SELL, 0.005 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        vm.prank(a);
        clob.postFillOrder(a, ICLOB.PostFillOrderArgs(0.005 ether - 1, 1 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL));
        Order memory o = clob.getOrder(r.orderId);
        assertEq(o.amount, 1, "1-wei order rests in the book");
        assertLt(o.amount, MIN_LIMIT_ORDER_AMOUNT_IN_BASE);
    }

    /// S: amend that increases size keeps queue priority (head of level)
    function test_BS_amendIncreaseKeepsPriority() external {
        address a = users[2];
        address b = users[3];
        _fund(a, baseToken, 10 ether);
        _fund(b, baseToken, 10 ether);
        ICLOB.PostLimitOrderResult memory ra =
            _post(a, Side.SELL, 0.01 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _post(b, Side.SELL, 5 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        vm.prank(a);
        clob.amend(a, ICLOB.AmendArgs(ra.orderId, 5 ether, 1 ether, 0, Side.SELL, ICLOB.LimitOrderType.POST_ONLY));
        assertEq(clob.getLimit(1 ether, Side.SELL).headOrder.unwrap(), ra.orderId, "a still at head after 500x size increase");
    }

    /// S: the limits-placed counter is global per market per tx, so an exempt caller's limits use up
    /// the budget of a different, non-exempt caller in the same transaction.
    function test_BS_limitCounterSharedAcrossCallers() external {
        LimitPlacer exempt = new LimitPlacer();
        LimitPlacer plain = new LimitPlacer();
        _setMaxLimitWhitelist(address(exempt), true);
        _fund(address(exempt), baseToken, 1 ether);
        _fund(address(plain), baseToken, 1 ether);
        // `plain` alone can place 1 order (max 2 per tx)
        plain.place(clob, 1, 2 ether, 0.005 ether);
        // in one tx: exempt places 3 then plain tries 1 -> reverts although plain placed 0 in this tx
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        exempt.placeThenCall(clob, 3, 3 ether, 0.005 ether, plain);
    }

    /// S: getNextOrders on the bid side walks to HIGHER prices, so it never returns the next (worse) bid level
    function test_BS_getNextOrdersBidDirection() external {
        address a = users[2];
        _fund(a, quoteToken, 10 ether);
        ICLOB.PostLimitOrderResult memory best =
            _post(a, Side.BUY, 0.01 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _post(a, Side.BUY, 0.01 ether, 0.5 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        Order[] memory os = clob.getNextOrders(best.orderId, 2);
        assertEq(os[0].id.unwrap(), best.orderId);
        assertEq(os[1].id.unwrap(), 0, "second bid level is not returned");
    }
}
