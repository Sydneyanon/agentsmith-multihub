// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order, OrderId} from "contracts/clob/types/Order.sol";
import {Limit} from "contracts/clob/types/Book.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";

contract Token6 is ERC20Harness {
    constructor() ERC20Harness("USD6", "USD6") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}

/// Arm X claim PoCs. Real protocol contracts from the contest test base (PoCTestBase / CLOBTestBase).
/// Only the market creation (owner, as in the base setUp) is done with the admin key; every attack step is a
/// plain user call. `users[]` from CLOBTestBase are max-limit-exempt (setUp default); attackers are fresh,
/// NON-exempt addresses.
contract XClaimsTest is PoCTestBase {
    address attacker = makeAddr("x-attacker");
    address victim = makeAddr("x-victim");

    // ---------------------------------------------------------------- helpers
    function _deposit(address who, ERC20Harness tkn, address am, uint256 amt) internal {
        tkn.mint(who, amt);
        vm.startPrank(who);
        tkn.approve(am, amt);
        accountManager.deposit(who, address(tkn), amt);
        vm.stopPrank();
    }

    function _limit(CLOB c, address who, Side side, uint256 amt, uint256 price, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory)
    {
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: amt,
            price: price,
            cancelTimestamp: 0,
            side: side,
            clientOrderId: 0,
            limitOrderType: t
        });
        vm.prank(who);
        return c.postLimitOrder(who, a);
    }

    function _fill(CLOB c, address who, Side side, uint256 amt, uint256 priceLimit, bool isBase)
        internal
        returns (ICLOB.PostFillOrderResult memory)
    {
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: amt,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: isBase,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        vm.prank(who);
        return c.postFillOrder(who, a);
    }

    function _countAskLevels(CLOB c) internal view returns (uint256 n) {
        (, uint256 p) = c.getTOB();
        while (p != type(uint256).max && p != 0) {
            n++;
            p = c.getNextBiggestPrice(p, Side.SELL);
        }
    }

    // =====================================================================
    // X-01: maxNumLimitsPerSide cap is bypassed permanently (size()==max check + single-order eviction)
    // =====================================================================
    function test_X01_maxLimitsPerSide_bypass() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        assertEq(MAXL, 1000);
        uint256 amt = 0.01 ether;
        // honest makers fill the ask side to exactly MAXL price levels, worst (highest) level holds 2 orders
        uint256 worst = (2000 + MAXL - 1) * TICK_SIZE;
        // (the worst level gets its 2 orders first: once the side is full nobody can join the worst level,
        //  see X-S04)
        setupOrder(Side.SELL, users[0], amt, worst);
        setupOrder(Side.SELL, users[1], amt, worst);
        for (uint256 i; i < MAXL - 1; ++i) {
            setupOrder(Side.SELL, users[i % 5], amt, (2000 + i) * TICK_SIZE);
        }
        assertEq(_countAskLevels(clob), MAXL, "book full");
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 2);

        // fresh NON-exempt attacker with min-size orders only
        baseToken.mint(attacker, 1 ether);
        vm.startPrank(attacker);
        baseToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(attacker, address(baseToken), 1 ether);
        vm.stopPrank();

        // 1) one competitive order: only the TAIL order of the worst level is popped, the level survives
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 1999 * TICK_SIZE, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 1, "worst level still present");
        assertEq(_countAskLevels(clob), MAXL + 1, "cap exceeded by one");

        // 2) from now on size() != max, so the competitiveness check never runs again: even orders WORSE than
        //    the worst level are accepted and no one is evicted
        for (uint256 i; i < 50; ++i) {
            _limit(
                clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, (9000 + i) * TICK_SIZE,
                ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            );
        }
        assertEq(_countAskLevels(clob), MAXL + 51, "cap permanently disabled");
        emit log_named_uint("ask levels with cap 1000", _countAskLevels(clob));
    }

    /// Control: with a single order at the worst level the cap holds (eviction removes the level).
    function test_X01_control_capHoldsWhenWorstLevelHasOneOrder() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        for (uint256 i; i < MAXL; ++i) {
            setupOrder(Side.SELL, users[i % 5], 0.01 ether, (2000 + i) * TICK_SIZE);
        }
        setupOrder(Side.SELL, users[0], 0.01 ether, 1999 * TICK_SIZE);
        assertEq(_countAskLevels(clob), MAXL);
        baseToken.mint(attacker, 1 ether);
        vm.startPrank(attacker);
        baseToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(attacker, address(baseToken), 1 ether);
        vm.stopPrank();
        vm.expectRevert(CLOB.MaxOrdersInBookPostNotCompetitive.selector);
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 9000 * TICK_SIZE, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
    }

    // =====================================================================
    // X-02: ZeroCostTrade check uses bitwise AND -> valid crossing limit orders revert
    // =====================================================================
    function _usd6Market() internal returns (CLOB c, Token6 usd) {
        usd = new Token6();
        SettingsParams memory s = SettingsParams({
            owner: address(this),
            maxLimitsPerTx: 20,
            minLimitOrderAmountInBase: 0.005 ether,
            tickSize: 1e4, // 0.01 USD
            lotSizeInBase: 1
        });
        c = CLOB(clobManager.createMarket(address(tokenA), address(usd), s));
    }

    function test_X02_limitAsk_crossing_reverts_ZeroCostTrade() public {
        (CLOB c, Token6 usd) = _usd6Market();
        uint256 price = 10e6; // 10 USD per token
        // maker bids 1 token @ 10 USD
        _deposit(victim, usd, address(accountManager), 10e6);
        _limit(c, victim, Side.BUY, 1 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        // taker sells 1 token with a GTC limit at the same price: base 1e18, quote 1e7 -> (1e18 & 1e7) == 0
        _deposit(attacker, ERC20Harness(address(tokenA)), address(accountManager), 1 ether);
        assertEq(uint256(1 ether) & uint256(10e6), 0);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _limit(c, attacker, Side.SELL, 1 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        // the same trade as a fill order settles fine -> the limit-path check is wrong, not the trade
        ICLOB.PostFillOrderResult memory r = _fill(c, attacker, Side.SELL, 1 ether, price, true);
        assertEq(r.quoteTokenAmountTraded, int256(10e6));
        assertEq(r.baseTokenAmountTraded, -int256(1 ether));
    }

    function test_X02_limitBid_crossing_reverts_and_control() public {
        (CLOB c, Token6 usd) = _usd6Market();
        // maker asks 1 token @ 10 USD
        _deposit(victim, ERC20Harness(address(tokenA)), address(accountManager), 3 ether);
        _limit(c, victim, Side.SELL, 1 ether, 10e6, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, usd, address(accountManager), 100e6);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _limit(c, attacker, Side.BUY, 1 ether, 10e6, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        // control: 1.5 tokens @ 10 USD (base 1.5e18, quote 15e6 share a bit) crosses fine
        _limit(c, victim, Side.SELL, 0.5 ether, 10e6, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, attacker, Side.BUY, 1.5 ether, 10e6, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(r.baseTokenAmountTraded, int256(1.5 ether));
        assertEq(r.quoteTokenAmountTraded, -int256(15e6));
    }

    /// Frequency on a 6-dec quote / 18-dec base market for round sizes and round prices.
    function test_X02_frequency_roundValues() public pure {
        uint256[8] memory sizes = [uint256(0.01 ether), 0.05 ether, 0.1 ether, 0.25 ether, 0.5 ether, 1 ether, 2 ether, 10 ether];
        uint256[6] memory prices = [uint256(1e6), 2e6, 5e6, 10e6, 100e6, 3000e6];
        uint256 bad;
        for (uint256 i; i < 8; ++i) {
            for (uint256 j; j < 6; ++j) {
                uint256 q = sizes[i] * prices[j] / 1e18;
                if (q != sizes[i] && (q & sizes[i]) == 0) bad++;
            }
        }
        assertGt(bad, 0);
    }

    // =====================================================================
    // X-03: minLimitOrderAmountInBase bypass: resting orders of 1 wei via self partial fill
    // =====================================================================
    function test_X03_dustOrders_bypass_minLimitOrderAmount() public {
        CLOB c = CLOB(abCLOB); // PoCTestBase market: min 0.005e18, lot 1, tick 1e14, maxLimitsPerTx 20
        uint256 minAmt = c.getMarketSettings().minLimitOrderAmountInBase;
        _deposit(attacker, tokenB, address(accountManager), 1 ether); // base
        _deposit(attacker, tokenA, address(accountManager), 1 ether); // quote

        uint256 baseBefore = accountManager.getAccountBalance(attacker, address(tokenB));
        uint256 quoteBefore = accountManager.getAccountBalance(attacker, address(tokenA));

        uint256 N = 20;
        // descending ask prices so each self-fill only touches the order just posted
        for (uint256 i; i < N; ++i) {
            uint256 price = (1000 - i) * 1e14; // 0.1 .. 0.0981 quote per base
            ICLOB.PostLimitOrderResult memory r =
                _limit(c, attacker, Side.SELL, minAmt, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
            // self buy all but 1 wei of it
            _fill(c, attacker, Side.BUY, minAmt - 1, price, true);
            Order memory o = c.getOrder(r.orderId);
            assertEq(o.amount, 1, "1-wei resting order");
            assertLt(o.amount, minAmt);
        }
        assertEq(c.getNumAsks(), N, "N dust orders on the book");
        assertEq(_countAskLevels(c), N, "N dust price levels at the top of the book");

        uint256 baseCost = baseBefore - accountManager.getAccountBalance(attacker, address(tokenB));
        uint256 quoteCost = quoteBefore - accountManager.getAccountBalance(attacker, address(tokenA));
        emit log_named_uint("capital that should be locked (N * min, base wei)", N * minAmt);
        emit log_named_uint("attacker base spent incl. locked dust + fees (wei)", baseCost);
        emit log_named_uint("attacker quote spent on fees (wei)", quoteCost);
        // attacker locks ~N wei instead of N*min; only fees are paid
        assertLt(baseCost, N * minAmt / 100, "<1% of the capital the min size is meant to require");
        // harm in numbers: the base capital actually resting on the book behind N top-of-book levels is N wei
        // (1 wei per order), against N * minLimitOrderAmountInBase = 1e17 wei the min size should require.
        uint256 resting;
        {
            (, uint256 p) = c.getTOB();
            while (p != type(uint256).max && p != 0) {
                Limit memory l = c.getLimit(p, Side.SELL);
                assertEq(l.numOrders, 1, "one order per dust level");
                resting += c.getOrder(OrderId.unwrap(l.headOrder)).amount;
                p = c.getNextBiggestPrice(p, Side.SELL);
            }
        }
        assertEq(resting, N, "attacker capital at rest: N orders x 1 wei = 20 wei of base");
        assertEq(N * minAmt - resting, 1e17 - 20, "min-size capital requirement avoided: 1e17 - 20 wei of base");
        // the only real cost to the attacker is fees: exact amounts at these sizes
        assertEq(baseCost, 50000000000000, "attacker base cost incl. 20 wei dust and fees: 5e13 wei (0.05% of 1e17)");
        assertEq(quoteCost, 2971499999980, "attacker quote cost (fees): 2971499999980 wei");

        // honest taker market-buy that only reaches the dust levels: every match is 1 wei base for 0 quote,
        // so the whole fill reverts ZeroCostTrade
        _deposit(victim, tokenA, address(accountManager), 1 ether);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _fill(c, victim, Side.BUY, 0.004 ether, 0.0999 ether, true);
        // with real liquidity behind the dust, the taker pays gas to walk and delete all N dust orders first
        _deposit(victim, tokenB, address(accountManager), 1 ether);
        _limit(c, victim, Side.SELL, 0.01 ether, 1100 * 1e14, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(julien, tokenA, address(accountManager), 1 ether);
        uint256 g = gasleft();
        ICLOB.PostFillOrderResult memory fr = _fill(c, julien, Side.BUY, 0.004 ether, 0.2 ether, true);
        emit log_named_uint("taker gas incl. walking N dust orders", g - gasleft());
        assertEq(fr.baseTokenAmountTraded, int256(0.004 ether), "filled");
        assertEq(c.getNumAsks(), 1, "dust orders consumed by the taker");
    }

    // =====================================================================
    // seen-low tests
    // =====================================================================

    /// X-S03: an ask at an astronomically high price makes any base-denominated BUY fill that reaches it
    /// revert with overflow (instead of IOC partial fill).
    function test_XS03_hugePriceAsk_overflowsBaseBuyFill() public {
        uint256 hugePrice = (type(uint256).max / 1e16 / TICK_SIZE) * TICK_SIZE; // 0.1e18 base * p overflows
        setupOrder(Side.SELL, users[0], 0.1 ether, 1000 * TICK_SIZE);
        // attacker posts min-size ask at huge price (ask side has no multiplication at post)
        baseToken.mint(attacker, 1 ether);
        vm.startPrank(attacker);
        baseToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(attacker, address(baseToken), 1 ether);
        vm.stopPrank();
        _limit(clob, attacker, Side.SELL, 0.1 ether, hugePrice, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        // taker market-buys 0.2 base with no price limit: reverts
        quoteToken.mint(victim, 1 ether);
        vm.startPrank(victim);
        quoteToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(victim, address(quoteToken), 1 ether);
        vm.stopPrank();
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: 0.2 ether,
            priceLimit: type(uint256).max,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        vm.prank(victim);
        vm.expectRevert(); // arithmetic overflow in getQuoteTokenAmount
        clob.postFillOrder(victim, a);
        // with a sane price limit the same fill works
        a.priceLimit = 2000 * TICK_SIZE;
        vm.prank(victim);
        clob.postFillOrder(victim, a);
    }

    /// X-S04: book full + new order at an EXISTING level still evicts the worst order (unneeded).
    function test_XS04_unneededEviction_existingLevel() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        for (uint256 i; i < MAXL; ++i) {
            setupOrder(Side.SELL, users[i % 5], 0.01 ether, (2000 + i) * TICK_SIZE);
        }
        uint256 worst = (2000 + MAXL - 1) * TICK_SIZE;
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 1);
        baseToken.mint(attacker, 1 ether);
        vm.startPrank(attacker);
        baseToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(attacker, address(baseToken), 1 ether);
        vm.stopPrank();
        // joins the existing level 2000 (no new level needed) - still evicts the worst maker
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 2000 * TICK_SIZE, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 0, "worst maker evicted");
        assertEq(_countAskLevels(clob), MAXL - 1, "book now below cap");
    }

    /// X-S04b: book full: an order at the price of the worst EXISTING level reverts although it adds no level.
    function test_XS04b_cannotJoinWorstLevelWhenFull() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        for (uint256 i; i < MAXL; ++i) {
            setupOrder(Side.SELL, users[i % 5], 0.01 ether, (2000 + i) * TICK_SIZE);
        }
        uint256 worst = (2000 + MAXL - 1) * TICK_SIZE;
        baseToken.mint(attacker, 1 ether);
        vm.startPrank(attacker);
        baseToken.approve(address(accountManager), 1 ether);
        accountManager.deposit(attacker, address(baseToken), 1 ether);
        vm.stopPrank();
        vm.expectRevert(CLOB.MaxOrdersInBookPostNotCompetitive.selector);
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, worst, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
    }

    /// X-S05: taker BUY pays floor(base*price/S): rounding favours the taker at the smallest amounts.
    function test_XS05_takerBuyRoundsDown() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, address(accountManager), 1 ether);
        uint256 price = 1999 * 1e14; // 0.1999
        _limit(c, victim, Side.SELL, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, tokenA, address(accountManager), 1 ether);
        // buy 10 wei of base worth 1.999 quote wei -> pays 1
        ICLOB.PostFillOrderResult memory r = _fill(c, attacker, Side.BUY, 10, price, true);
        assertEq(r.baseTokenAmountTraded, 10);
        assertEq(r.quoteTokenAmountTraded, -1);
        // 4 wei of base worth 0.7996 quote -> ZeroCostTrade guard
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _fill(c, attacker, Side.BUY, 4, price, true);
    }

    /// X-S06: partially filled bid leaves quote open-interest dust that no order owns.
    function test_XS06_bidPartialFills_leaveOIDust() public {
        CLOB c = CLOB(abCLOB);
        uint256 price = 1999 * 1e14;
        _deposit(victim, tokenA, address(accountManager), 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, victim, Side.BUY, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, tokenB, address(accountManager), 1 ether);
        for (uint256 i; i < 9; ++i) _fill(c, attacker, Side.SELL, 0.001 ether + 7, 0, true);
        Order memory o = c.getOrder(r.orderId);
        (uint256 qOI,) = c.getOpenInterest();
        uint256 owned = o.amount * price / 1e18;
        emit log_named_uint("quote OI", qOI);
        emit log_named_uint("quote owned by the open order", owned);
        assertGt(qOI, owned, "unowned OI dust");
        // cancel the order: dust stays in OI with no order
        vm.prank(victim);
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        c.cancel(victim, ICLOB.CancelArgs(ids));
        (qOI,) = c.getOpenInterest();
        assertGt(qOI, 0, "OI > 0 on an empty bid book");
    }

    /// X-S07: amend that keeps side+price ignores the new cancelTimestamp.
    function test_XS07_amendAmountIgnoresTimestamp() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, address(accountManager), 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, victim, Side.SELL, 0.01 ether, 1e17, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        ICLOB.AmendArgs memory a = ICLOB.AmendArgs({
            orderId: r.orderId,
            amountInBase: 0.02 ether,
            price: 1e17,
            cancelTimestamp: uint32(block.timestamp + 10),
            side: Side.SELL,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        vm.prank(victim);
        c.amend(victim, a);
        assertEq(c.getOrder(r.orderId).cancelTimestamp, 0, "expiry not applied");
        assertEq(c.getOrder(r.orderId).amount, 0.02 ether);
    }

    /// X-S08: CLOB.setLotSizeInBase has no caller in CLOBManager; natspec says 0 disables lot size but 0 reverts.
    function test_XS08_lotSizeSetterUnreachable() public {
        (bool ok,) = address(clobManager).call(abi.encodeWithSignature("setLotSizeInBase(uint256)", 0));
        assertFalse(ok, "no manager entry point");
        vm.prank(address(clobManager));
        vm.expectRevert();
        clob.setLotSizeInBase(0);
    }
    /// X-S14: amend of a bid amount by less than one quote atom of value reverts ZeroOrder.
    function test_XS14_amendBidTinyChange_ZeroOrder() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenA, address(accountManager), 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, victim, Side.BUY, 0.01 ether, 1e14, ICLOB.LimitOrderType.POST_ONLY);
        ICLOB.AmendArgs memory a = ICLOB.AmendArgs({
            orderId: r.orderId,
            amountInBase: 0.01 ether + 1,
            price: 1e14,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        vm.prank(victim);
        vm.expectRevert(CLOB.ZeroOrder.selector);
        c.amend(victim, a);
    }
}
