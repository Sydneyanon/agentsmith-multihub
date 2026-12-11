// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Reviewer D (chain step) practice tests. Real protocol contracts from the contest PoC base
// (PoCTestBase -> CLOBTestBase): AccountManager, CLOBManager, CLOB (beacon proxy). Only ERC20 tokens are
// harnesses. No vm.store. Admin calls only where the test name says so (routine documented setters).

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {Limit, BookLib} from "contracts/clob/types/Book.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";

contract TokDecD is ERC20 {
    uint8 internal immutable _d;

    constructor(string memory n, uint8 d) ERC20(n, n) {
        _d = d;
    }

    function decimals() public view override returns (uint8) {
        return _d;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Ordinary taker contract: owns its own account and sends many small fill orders in one transaction.
contract SlicerD {
    function run(CLOB clob, uint256 slice, uint256 priceLimit, uint256 n) external {
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: slice,
            priceLimit: priceLimit,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        for (uint256 i; i < n; i++) {
            clob.postFillOrder(address(this), f);
        }
    }

    function depositAll(AccountManager am, address token) external {
        uint256 bal = ERC20(token).balanceOf(address(this));
        ERC20(token).approve(address(am), bal);
        am.deposit(address(this), token, bal);
    }
}

/// Places several limit orders in ONE call (forge clears transient storage between top-level calls).
contract BatchD {
    function post(CLOB clob, ICLOB.PostLimitOrderArgs memory a, uint256 n) external {
        for (uint256 i; i < n; i++) {
            clob.postLimitOrder(address(this), a);
        }
    }

    function depositAll(AccountManager am, address token) external {
        uint256 bal = ERC20(token).balanceOf(address(this));
        ERC20(token).approve(address(am), bal);
        am.deposit(address(this), token, bal);
    }

    function cancel(CLOB clob, uint256[] memory ids) external {
        clob.cancel(address(this), ICLOB.CancelArgs({orderIds: ids}));
    }
}

contract ReviewD is PoCTestBase {
    address attacker = makeAddr("attackerD");
    address honest = makeAddr("honestD");
    address victim = makeAddr("victimD");
    address rescuer = makeAddr("rescuerD");

    uint256 constant MIN = 0.005 ether; // MIN_LIMIT_ORDER_AMOUNT_IN_BASE of the contest base
    uint256 constant TICK = 0.0001 ether;

    ICLOB.LimitOrderType constant GTC = ICLOB.LimitOrderType.GOOD_TILL_CANCELLED;
    ICLOB.LimitOrderType constant PO = ICLOB.LimitOrderType.POST_ONLY;

    // ------------------------------------------------------------------ helpers

    function _fund(address user, address token, uint256 amount) internal {
        TokDecD(token).mint(user, amount);
        vm.startPrank(user);
        ERC20(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _bal(address user, address token) internal view returns (uint256) {
        return accountManager.getAccountBalance(user, token);
    }

    function _limitOn(CLOB c, address user, Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory)
    {
        ICLOB.PostLimitOrderArgs memory args = ICLOB.PostLimitOrderArgs({
            amountInBase: amount,
            price: price,
            cancelTimestamp: ts,
            side: side,
            clientOrderId: 0,
            limitOrderType: t
        });
        vm.prank(user);
        return c.postLimitOrder(user, args);
    }

    function _limit(address user, Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory)
    {
        return _limitOn(clob, user, side, amount, price, ts, t);
    }

    function _tryLimit(address user, Side side, uint256 amount, uint256 price, ICLOB.LimitOrderType t)
        internal
        returns (bool ok, bytes4 sel)
    {
        ICLOB.PostLimitOrderArgs memory args = ICLOB.PostLimitOrderArgs({
            amountInBase: amount,
            price: price,
            cancelTimestamp: 0,
            side: side,
            clientOrderId: 0,
            limitOrderType: t
        });
        vm.prank(user);
        bytes memory ret;
        (ok, ret) = address(clob).call(abi.encodeCall(CLOB.postLimitOrder, (user, args)));
        if (!ok && ret.length >= 4) sel = bytes4(ret);
    }

    function _fillArgs(Side side, uint256 amount, uint256 priceLimit, bool isBase, ICLOB.FillOrderType t)
        internal
        pure
        returns (ICLOB.PostFillOrderArgs memory)
    {
        return ICLOB.PostFillOrderArgs({
            amount: amount,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: isBase,
            fillOrderType: t
        });
    }

    function _tryFill(address user, Side side, uint256 amount, uint256 priceLimit, bool isBase)
        internal
        returns (bool ok, bytes4 sel)
    {
        ICLOB.PostFillOrderArgs memory f =
            _fillArgs(side, amount, priceLimit, isBase, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        vm.prank(user);
        bytes memory ret;
        (ok, ret) = address(clob).call(abi.encodeCall(CLOB.postFillOrder, (user, f)));
        if (!ok && ret.length >= 4) sel = bytes4(ret);
    }

    function _fill(address user, Side side, uint256 amount, uint256 priceLimit, bool isBase)
        internal
        returns (ICLOB.PostFillOrderResult memory)
    {
        vm.prank(user);
        return clob.postFillOrder(
            user, _fillArgs(side, amount, priceLimit, isBase, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
        );
    }

    // ---------------------------------------------------------------------------------------------
    // D-01 (chain F-02/F-25 -> F-15/F-39 -> F-03/F-08):
    //   link 1: a resting order can be cut down to a remainder below the minimum size (1 wei) by a fill;
    //   link 2: that remainder is worth 0 quote atoms (floor in getQuoteTokenAmount);
    //   link 3: every order that trades ONLY against it has quote == 0 and reverts ZeroCostTrade
    //           (fill path: `quote == 0 || base == 0`; limit path: `base != quote && base & quote == 0`),
    //           and post-only orders at or through its price revert PostOnlyOrderWouldFill.
    // End impact: with 1 wei of base and one self-trade's fees the attacker freezes the bid side below
    // the dust price: nobody can bid at or above it and nobody can lift it, until real ask liquidity
    // appears above it and a taker sweeps into that liquidity (or the dust owner cancels).
    // ---------------------------------------------------------------------------------------------
    function test_D01_dustRemainderFreezesPriceLevel() public {
        address base = address(baseToken);
        address quote = address(quoteToken);

        // Honest state: victim has a resting bid at 0.90 and wants to improve it later.
        _fund(victim, quote, 100 ether);
        uint256 victimBidId = _limit(victim, Side.BUY, 1 ether, 0.9 ether, 0, GTC).orderId;

        // Attacker: post-only min ask at 0.95 inside the spread, then buys back all but 1 wei of it.
        _fund(attacker, base, MIN);
        _fund(attacker, quote, 1 ether);
        uint256 atkQuoteBefore = _bal(attacker, quote);
        uint256 dustId = _limit(attacker, Side.SELL, MIN, 0.95 ether, 0, PO).orderId;
        _fill(attacker, Side.BUY, MIN - 1, 0.95 ether, true);

        assertEq(clob.getOrder(dustId).amount, 1, "1 wei ask rests at 0.95");
        assertEq(clob.getQuoteTokenAmount(0.95 ether, 1), 0, "the dust is worth 0 quote atoms");
        // attacker capital: 1 wei of base stays locked; the rest came back (minus fees on 0.005 base)
        uint256 atkCostQuote = atkQuoteBefore - _bal(attacker, quote);
        uint256 atkBaseBack = _bal(attacker, base);
        assertLt(atkCostQuote, 0.00001 ether, "attacker quote cost = maker fee only (3 bps of 0.00475)");
        assertGt(atkBaseBack, MIN - 0.00001 ether, "attacker has ~all base back (taker fee 5 bps)");
        emit log_named_uint("attacker quote cost (wei)", atkCostQuote);
        emit log_named_uint("attacker base not recovered (wei)", MIN - atkBaseBack);

        // 1. Nobody can post a bid at or above 0.95 any more.
        (bool ok, bytes4 sel) = _tryLimit(victim, Side.BUY, 1 ether, 0.95 ether, PO);
        assertFalse(ok);
        assertEq(sel, CLOB.PostOnlyOrderWouldFill.selector, "post-only bid at the dust price");
        (ok, sel) = _tryLimit(victim, Side.BUY, 1 ether, 0.96 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "GTC bid through the dust price");
        (ok, sel) = _tryLimit(victim, Side.BUY, 50 ether, 0.99 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "any size, any price above the dust");

        // 2. The victim cannot move the existing bid up either (amend is post-only).
        ICLOB.AmendArgs memory am = ICLOB.AmendArgs({
            orderId: victimBidId,
            amountInBase: 1 ether,
            price: 0.95 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(victim);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        clob.amend(victim, am);

        // 3. Nobody can lift the dust with a fill order: base-denominated and quote-denominated both revert.
        (ok, sel) = _tryFill(victim, Side.BUY, 1 ether, 0.99 ether, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "IOC buy (base amount)");
        (ok, sel) = _tryFill(victim, Side.BUY, 1 ether, type(uint256).max, false);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "IOC buy (quote amount, no price limit)");
        (ok, sel) = _tryFill(victim, Side.BUY, 1, 0.95 ether, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "buying exactly the 1 wei");

        // End state: best bid is stuck at 0.90, best ask is a 1-wei order nobody can trade against.
        (uint256 bestBid, uint256 bestAsk) = clob.getTOB();
        assertEq(bestBid, 0.9 ether, "best bid cannot rise to the dust price");
        assertEq(bestAsk, 0.95 ether);
        assertEq(clob.getNumAsks(), 1);
        (, uint256 baseOi) = clob.getOpenInterest();
        assertEq(baseOi, 1, "whole ask side = 1 wei");

        // Time does not help.
        vm.warp(block.timestamp + 30 days);
        (ok, sel) = _tryLimit(victim, Side.BUY, 1 ether, 0.96 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "still frozen 30 days later");

        // Control (bounds of the claim): once somebody else adds REAL ask liquidity above the dust and a
        // taker sweeps into it, the dust goes away and bidding works again. The attacker can then repeat.
        _fund(rescuer, base, 1 ether);
        _limit(rescuer, Side.SELL, 1 ether, 0.97 ether, 0, PO);
        _fill(victim, Side.BUY, 0.01 ether, 0.97 ether, true);
        assertEq(clob.getOrder(dustId).amount, 0, "dust swept together with real liquidity");
        (ok,) = _tryLimit(victim, Side.BUY, 1 ether, 0.96 ether, GTC);
        assertTrue(ok, "control: bid at 0.96 works without the dust");
    }

    // Same chain, but the dust is carved out of an HONEST maker's order by an ordinary taker (no self-trade,
    // no order placement by the attacker at all), and on the bid side: sellers are frozen.
    function test_D01b_takerLeavesOneWeiOfVictimBid_sellersFrozen() public {
        address base = address(baseToken);
        address quote = address(quoteToken);

        _fund(honest, quote, 10 ether);
        uint256 bidId = _limit(honest, Side.BUY, 1 ether, 0.9 ether, 0, GTC).orderId;

        // attacker sells 1 ether - 1 wei into the honest bid (a normal trade at the market price)
        _fund(attacker, base, 1 ether);
        _fill(attacker, Side.SELL, 1 ether - 1, 0.9 ether, true);
        assertEq(clob.getOrder(bidId).amount, 1, "honest maker is left with a 1 wei bid");

        // Any seller is now refused at or below 0.90: limit asks and fill sells.
        _fund(victim, base, 10 ether);
        (bool ok, bytes4 sel) = _tryLimit(victim, Side.SELL, 1 ether, 0.9 ether, PO);
        assertFalse(ok);
        assertEq(sel, CLOB.PostOnlyOrderWouldFill.selector);
        (ok, sel) = _tryLimit(victim, Side.SELL, 1 ether, 0.85 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector);
        (ok, sel) = _tryFill(victim, Side.SELL, 1 ether, 0, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "market sell with no price limit reverts");
        (uint256 bestBid, uint256 bestAsk) = clob.getTOB();
        assertEq(bestBid, 0.9 ether);
        assertEq(bestAsk, type(uint256).max, "no ask could be placed at or below 0.90");
    }

    // D-01 "repeat" link (adds F-38/F-01 eviction): the attacker repeats the dust trick on 1000 fresh best-ask
    // levels (the per-side level cap). Each level costs 1 wei of base. Once the cap is reached every new
    // dust level evicts the worst (honest) ask. End state: the whole ask side is 1000 wei of dust, a market
    // buy of any size reverts, honest asks above the dust band are refused as "not competitive".
    function test_D01c_dustLevelsReplaceWholeAskSide() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        uint256 cap = clob.maxNumLimitsPerSide(); // 1000

        // honest book: 3 ask levels with real size, one bid far below
        _fund(honest, base, 30 ether);
        _fund(honest, quote, 10 ether);
        _limit(honest, Side.SELL, 10 ether, 0.95 ether, 0, GTC);
        _limit(honest, Side.SELL, 10 ether, 0.96 ether, 0, GTC);
        _limit(honest, Side.SELL, 10 ether, 0.97 ether, 0, GTC);
        _limit(honest, Side.BUY, 1 ether, 0.5 ether, 0, GTC);

        _fund(attacker, base, MIN + 0.003 ether); // one min order + room for 1000 rounds of fees
        _fund(attacker, quote, 0.01 ether);
        uint256 atkBase0 = _bal(attacker, base);
        uint256 atkQuote0 = _bal(attacker, quote);
        for (uint256 i; i < cap; i++) {
            uint256 price = 0.94 ether - i * TICK; // each one is the new best ask
            _limit(attacker, Side.SELL, MIN, price, 0, PO);
            _fill(attacker, Side.BUY, MIN - 1, price, true);
        }

        assertEq(clob.getNumAsks(), cap, "ask side: 1000 orders");
        (, uint256 baseOi) = clob.getOpenInterest();
        assertEq(baseOi, cap, "ask side total size: 1000 wei");
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, 0, "honest ask 0.95 evicted");
        assertEq(clob.getLimit(0.96 ether, Side.SELL).numOrders, 0, "honest ask 0.96 evicted");
        assertEq(clob.getLimit(0.97 ether, Side.SELL).numOrders, 0, "honest ask 0.97 evicted");
        assertEq(_bal(honest, base), 30 ether, "honest maker's 30 ether of asks were cancelled (refunded)");

        uint256 baseCost = atkBase0 - _bal(attacker, base);
        uint256 quoteCost = atkQuote0 - _bal(attacker, quote);
        emit log_named_uint("attacker total base cost for 1000 levels (wei)", baseCost);
        emit log_named_uint("attacker total quote cost for 1000 levels (wei)", quoteCost);
        assertLt(baseCost, 0.003 ether, "taker fees on 1000 self-fills of 0.005 (5 bps) + 1000 wei locked");
        assertLt(quoteCost, 0.003 ether, "maker fees on 1000 self-fills (3 bps)");

        // nobody can buy anything: every match is worth 0 quote, total 0 -> ZeroCostTrade
        _fund(victim, quote, 100 ether);
        (bool ok, bytes4 sel) = _tryFill(victim, Side.BUY, 1 ether, type(uint256).max, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "market buy with no price limit reverts");
        (ok, sel) = _tryLimit(victim, Side.BUY, 1 ether, 0.945 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector, "limit bid through the whole band reverts");
        // honest maker cannot restore asks at the old prices
        (ok, sel) = _tryLimit(honest, Side.SELL, 10 ether, 0.95 ether, GTC);
        assertFalse(ok);
        assertEq(sel, CLOB.MaxOrdersInBookPostNotCompetitive.selector, "book 'full' of dust");
    }

    // ---------------------------------------------------------------------------------------------
    // D-02 (chain F-15/F-39 -> repeat -> quote token with a valuable atom):
    //   link 1: a BUY taker pays floor(base * price / baseSize) per match (rounded in the TAKER's favour);
    //   link 2: fill orders have no minimum size and no per-tx limit, so the taker slices the purchase so
    //           that every slice is worth just under 2 quote atoms and pays 1;
    //   link 3: on a market whose quote atom has real value (2-decimals stablecoin here) the maker is
    //           paid about half the price of everything bought this way.
    // ---------------------------------------------------------------------------------------------
    function test_D02_subAtomSlicesBuyAtHalfPrice() public {
        TokDecD q2 = new TokDecD("GUSD2", 2); // 2-decimals dollar token: 1 atom = $0.01
        TokDecD b18 = new TokDecD("BASE18", 18);
        // price unit: quote atoms per 1e18 base. $1.00 = 100. tick = 1 atom, min order = 1 token.
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q2),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 1 ether,
                    tickSize: 1,
                    lotSizeInBase: 1
                })
            )
        );

        // Honest maker sells 10 tokens at $1.00 (expects $10.00 = 1000 atoms, less 3 bps maker fee).
        _fund(honest, address(b18), 10 ether);
        _limitOn(m, honest, Side.SELL, 10 ether, 100, 0, GTC);

        // Attacker: a plain contract account with $10.
        SlicerD s = new SlicerD();
        q2.mint(address(s), 1000);
        s.depositAll(accountManager, address(q2));

        // each slice: 0.0199 token = 1.99 atoms of value, pays floor(1.99) = 1 atom
        uint256 slice = 0.0199 ether;
        assertEq(m.getQuoteTokenAmount(100, slice), 1);
        uint256 n = 500; // 500 fills, split over 5 transactions of 100 fills
        for (uint256 i; i < 5; i++) {
            s.run(m, slice, 100, n / 5);
        }

        uint256 baseBought = accountManager.getAccountBalance(address(s), address(b18));
        uint256 quotePaid = 1000 - accountManager.getAccountBalance(address(s), address(q2));
        uint256 makerGot = accountManager.getAccountBalance(honest, address(q2));
        uint256 fairAtoms = (n * slice * 100) / 1e18; // 995 atoms = $9.95

        assertEq(quotePaid, 500, "attacker paid $5.00");
        assertEq(fairAtoms, 995, "for base worth $9.95 at the maker's price");
        assertGt(baseBought, 9.94 ether, "attacker holds 9.95 tokens less 5 bps taker fee");
        assertEq(makerGot, 500, "maker received $5.00 for 9.95 tokens (maker fee floors to 0)");
        assertEq(fairAtoms - makerGot, 495, "maker short-paid by $4.95 = 49.7% of the sale");
        emit log_named_uint("base bought (wei)", baseBought);
        emit log_named_uint("quote paid (atoms, 2 decimals)", quotePaid);
        emit log_named_uint("fair cost at maker price (atoms)", fairAtoms);
    }

    // Same mechanics on an 18-decimals base / 6-decimals quote market (USDC-like): the discount is the same
    // ~50% but one atom is 1e-6 dollars, so this variant is dust. Recorded as an observation (D-S09).
    function test_DS_subAtomSlices_usdcLikeIsDust() public {
        TokDecD q6 = new TokDecD("USD6", 6);
        TokDecD b18 = new TokDecD("BASE18b", 18);
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q6),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 0.01 ether,
                    tickSize: 1e4,
                    lotSizeInBase: 1
                })
            )
        );
        _fund(honest, address(b18), 10 ether);
        _limitOn(m, honest, Side.SELL, 10 ether, 1e6, 0, GTC);
        SlicerD s = new SlicerD();
        q6.mint(address(s), 1e6);
        s.depositAll(accountManager, address(q6));
        uint256 slice = 1.999999e12; // 1.999999 atoms of value
        uint256 g = gasleft();
        s.run(m, slice, 1e6, 100);
        g -= gasleft();
        uint256 paid = 1e6 - accountManager.getAccountBalance(address(s), address(q6));
        assertEq(paid, 100, "100 atoms paid for 199.9999 atoms of value");
        emit log_named_uint("gas for 100 slices", g);
        emit log_named_uint("atoms gained (1e-6 USD each)", 99);
    }

    // D-S10: (F-16/F-33 + low-decimals quote) taker SELL fee is taken in quote with floor: on the 2-decimals
    // quote market every slice under 2000 atoms ($20) pays no taker fee; the same $1,990 sold in one order pays.
    function test_DS_feeFreeSlicesOnLowDecimalQuote() public {
        TokDecD q2 = new TokDecD("GUSD2b", 2);
        TokDecD b18 = new TokDecD("BASE18c", 18);
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q2),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 1 ether,
                    tickSize: 1,
                    lotSizeInBase: 1
                })
            )
        );
        _fund(honest, address(q2), 1_000_000);
        _limitOn(m, honest, Side.BUY, 5000 ether, 100, 0, GTC);
        _fund(victim, address(b18), 4000 ether);
        // one order of 1990 tokens: fee = floor(199000 * 5000 / 1e7) = 99 atoms
        vm.prank(victim);
        ICLOB.PostFillOrderResult memory r =
            m.postFillOrder(victim, _fillArgs(Side.SELL, 1990 ether, 100, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL));
        assertEq(r.takerFee, 99);
        // 100 slices of 19.9 tokens: fee = floor(1990 * 5000 / 1e7) = 0 each
        uint256 fees;
        for (uint256 i; i < 100; i++) {
            vm.prank(victim);
            r = m.postFillOrder(
                victim, _fillArgs(Side.SELL, 19.9 ether, 100, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
            );
            fees += r.takerFee;
        }
        assertEq(fees, 0, "same volume, zero taker fee");
    }

    // ---------------------------------------------------------------------------------------------
    // D-S01: an EXPIRED order keeps counting for the post-only check. One expired min-size ask blocks every
    // post-only bid and every amend at or through its price; a GTC bid cleans it (and refunds the owner).
    // ---------------------------------------------------------------------------------------------
    function test_DS_expiredOrderBlocksPostOnlyAndAmend() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        _fund(victim, quote, 100 ether);
        uint256 bidId = _limit(victim, Side.BUY, 1 ether, 0.9 ether, 0, GTC).orderId;

        _fund(attacker, base, MIN);
        _limit(attacker, Side.SELL, MIN, 0.91 ether, uint32(block.timestamp), PO); // dies next second
        vm.warp(block.timestamp + 1);

        (bool ok, bytes4 sel) = _tryLimit(victim, Side.BUY, 1 ether, 0.91 ether, PO);
        assertFalse(ok);
        assertEq(sel, CLOB.PostOnlyOrderWouldFill.selector, "post-only blocked by an order that cannot fill");
        ICLOB.AmendArgs memory am = ICLOB.AmendArgs({
            orderId: bidId,
            amountInBase: 1 ether,
            price: 0.92 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(victim);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        clob.amend(victim, am);

        // a fill that meets only the expired order reverts, so the cleanup is rolled back
        (ok, sel) = _tryFill(victim, Side.BUY, 1 ether, 0.95 ether, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector);
        assertEq(clob.getNumAsks(), 1, "expired ask still on the book");

        // GTC bid crossing it removes it, refunds the attacker in full and posts
        (ok,) = _tryLimit(victim, Side.BUY, 1 ether, 0.91 ether, GTC);
        assertTrue(ok, "GTC bid cleans the expired ask");
        assertEq(clob.getNumAsks(), 0);
        assertEq(_bal(attacker, base), MIN, "attacker fully refunded: the block cost gas only");
    }

    // ---------------------------------------------------------------------------------------------
    // D-D01 (dropped: known, Zellic CLOB 4.1): expired orders stacked on ONE price level must all be removed
    // inside a single matching call; there is no partial progress. Observation: gas per removal vs placement.
    // ---------------------------------------------------------------------------------------------
    function test_DD_expiredStackGasAndNoPartialProgress() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        uint256 n = 300;
        BatchD b = new BatchD();
        TokDecD(base).mint(address(b), MIN * n);
        b.depositAll(accountManager, base);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: MIN,
            price: 0.95 ether,
            cancelTimestamp: uint32(block.timestamp),
            side: Side.SELL,
            clientOrderId: 0,
            limitOrderType: PO
        });
        uint256 gPlace;
        for (uint256 i; i < n / 2; i++) {
            uint256 g0 = gasleft();
            b.post(clob, a, 2); // maxLimitsPerTx = 2 in the contest base: 2 per transaction
            gPlace += g0 - gasleft();
        }
        vm.warp(block.timestamp + 1);
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, n);

        _fund(rescuer, base, 1 ether);
        _limit(rescuer, Side.SELL, 1 ether, 0.96 ether, 0, PO);
        _fund(victim, quote, 10 ether);

        // with a gas budget below what all removals need, the buy cannot complete and nothing is removed
        ICLOB.PostFillOrderArgs memory f =
            _fillArgs(Side.BUY, 0.01 ether, 0.96 ether, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        vm.prank(victim);
        (bool ok,) = address(clob).call{gas: 2_000_000}(abi.encodeCall(CLOB.postFillOrder, (victim, f)));
        assertFalse(ok, "out of gas: 300 expired orders need more than 2M gas");
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, n, "no partial progress");

        vm.prank(victim);
        uint256 g1 = gasleft();
        clob.postFillOrder(victim, f);
        uint256 gSweep = g1 - gasleft();
        emit log_named_uint("gas to place 1 expiring order (avg)", gPlace / n);
        emit log_named_uint("gas to remove 1 expired order in a match (avg)", gSweep / n);
        assertGt(gSweep / n, 5_000);
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, 0);
    }

    // ---------------------------------------------------------------------------------------------
    // D-S02: an operator approved ONLY for CLOB_LIMIT can take liquidity for the account (GTC limit order
    // that crosses), without the CLOB_FILL role.
    // ---------------------------------------------------------------------------------------------
    function test_DS_limitRoleOperatorCanTake() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        address op = makeAddr("opD");
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        _fund(victim, quote, 10 ether);
        vm.prank(victim);
        accountManager.approveOperator(op, 1 << uint256(OperatorRoles.CLOB_LIMIT));

        ICLOB.PostFillOrderArgs memory f =
            _fillArgs(Side.BUY, 1 ether, 0.9 ether, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        vm.prank(op);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        clob.postFillOrder(victim, f);

        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: 1 ether,
            price: 0.9 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            clientOrderId: 0,
            limitOrderType: GTC
        });
        vm.prank(op);
        ICLOB.PostLimitOrderResult memory r = clob.postLimitOrder(victim, a);
        assertEq(r.baseTokenAmountTraded, int256(1 ether), "limit-only operator executed a full taker trade");
        assertEq(r.amountPostedInBase, 0);
    }

    // ---------------------------------------------------------------------------------------------
    // D-S03: (F-02 + F-26) a 1-wei remainder keeps its queue position; the owner later amends it up to full
    // size and is still filled before a maker who has rested at that price the whole time.
    // ---------------------------------------------------------------------------------------------
    function test_DS_dustPlaceholderAmendedUpKeepsPriority() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        _fund(attacker, base, 5 ether + MIN);
        _fund(attacker, quote, 1 ether);
        uint256 id = _limit(attacker, Side.SELL, MIN, 0.95 ether, 0, PO).orderId;
        _fill(attacker, Side.BUY, MIN - 1, 0.95 ether, true); // placeholder of 1 wei, capital back

        _fund(honest, base, 5 ether);
        _limit(honest, Side.SELL, 5 ether, 0.95 ether, 0, PO); // honest maker queues behind 1 wei

        vm.warp(block.timestamp + 1 days);
        ICLOB.AmendArgs memory am = ICLOB.AmendArgs({
            orderId: id,
            amountInBase: 5 ether,
            price: 0.95 ether,
            cancelTimestamp: 0,
            side: Side.SELL,
            limitOrderType: PO
        });
        vm.prank(attacker);
        clob.amend(attacker, am);

        _fund(victim, quote, 10 ether);
        uint256 honestQ = _bal(honest, quote);
        uint256 atkQ = _bal(attacker, quote);
        _fill(victim, Side.BUY, 5 ether, 0.95 ether, true);
        assertEq(_bal(honest, quote), honestQ, "honest maker (resting for a day) got nothing");
        assertGt(_bal(attacker, quote) - atkQ, 4.74 ether, "attacker's just-enlarged order took the whole fill");
    }

    // ---------------------------------------------------------------------------------------------
    // D-S04: routine admin action (TICK_SIZE_SETTER raises the tick) + amend: resting orders whose price is
    // no longer a tick multiple cannot be amended in place (LimitPriceInvalid); cancel still works.
    // ---------------------------------------------------------------------------------------------
    function test_DS_tickChangeBlocksSamePriceAmend() public {
        address quote = address(quoteToken);
        _fund(victim, quote, 100 ether);
        uint256 id = _limit(victim, Side.BUY, 1 ether, 0.9001 ether, 0, GTC).orderId;

        ICLOB[] memory clobs = new ICLOB[](1);
        clobs[0] = ICLOB(address(clob));
        uint256[] memory ticks = new uint256[](1);
        ticks[0] = 0.001 ether;
        clobManager.setTickSizes(clobs, ticks); // test contract is the CLOBManager owner

        ICLOB.AmendArgs memory am = ICLOB.AmendArgs({
            orderId: id,
            amountInBase: 0.5 ether,
            price: 0.9001 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(victim);
        vm.expectRevert(BookLib.LimitPriceInvalid.selector);
        clob.amend(victim, am);

        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(victim);
        clob.cancel(victim, ICLOB.CancelArgs({orderIds: ids}));
        assertEq(_bal(victim, quote), 100 ether, "cancel still returns everything");
    }

    // ---------------------------------------------------------------------------------------------
    // D-S05: (F-19/F-35, "not tested" before) an ask at an extreme price makes an IOC buy with a high price
    // limit revert with a panic instead of filling what is available below it.
    // ---------------------------------------------------------------------------------------------
    function test_DS_extremeAskPanicsMarketBuy() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        _fund(attacker, base, MIN);
        uint256 extreme = (type(uint256).max / TICK) * TICK; // tick aligned, ~2^256
        _limit(attacker, Side.SELL, MIN, extreme, 0, PO);

        _fund(victim, quote, 100 ether);
        // buy more than the real depth with "no price limit": expected partial fill of 1 ether
        (bool ok, bytes4 sel) = _tryFill(victim, Side.BUY, 2 ether, type(uint256).max, true);
        assertFalse(ok, "whole IOC buy reverts");
        assertEq(sel, bytes4(keccak256("Panic(uint256)")), "arithmetic overflow in getQuoteTokenAmount");
        // with a sane limit the same order fills 1 ether
        ICLOB.PostFillOrderResult memory r = _fill(victim, Side.BUY, 2 ether, 1 ether, true);
        assertEq(r.baseTokenAmountTraded, int256(1 ether));
        // quote-denominated buy with no limit (what GTERouter sends) stops cleanly at the extreme ask
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        r = _fill(victim, Side.BUY, 5 ether, type(uint256).max, false);
        assertEq(r.baseTokenAmountTraded, int256(1 ether), "quote mode: base(Q) at the extreme price is 0, loop breaks");
    }

    // ---------------------------------------------------------------------------------------------
    // D-S06: accounting check for the chain "rounding dust -> last withdrawer": after partial fills, amends,
    // an expiry and cancels, everybody withdraws everything and fees are collected. AccountManager must be
    // able to pay all of it (surplus dust allowed, shortfall not).
    // ---------------------------------------------------------------------------------------------
    function test_DS_lastWithdrawerIsPaid_surplusDustOnly() public {
        address base = address(baseToken);
        address quote = address(quoteToken);
        address[3] memory us = [honest, victim, attacker];
        for (uint256 i; i < 3; i++) {
            _fund(us[i], base, 10 ether);
            _fund(us[i], quote, 10 ether);
        }
        // odd prices/amounts so every floor is inexact
        uint256 p1 = 0.3333 ether;
        uint256 bid1 = _limit(honest, Side.BUY, 1.000000000000000007 ether, p1, 0, GTC).orderId;
        uint256 bid2 = _limit(victim, Side.BUY, 0.777777777777777777 ether, p1 - TICK, uint32(block.timestamp + 10), GTC)
            .orderId;
        for (uint256 i; i < 25; i++) {
            _fill(attacker, Side.SELL, 0.0123456789012345 ether + i, p1, true); // 25 partial fills of bid1
        }
        ICLOB.AmendArgs memory am = ICLOB.AmendArgs({
            orderId: bid1,
            amountInBase: 0.511111111111111113 ether,
            price: p1,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(honest);
        clob.amend(honest, am);
        am.price = p1 + 3 * TICK;
        am.amountInBase = 0.4999999999999 ether;
        vm.prank(honest);
        clob.amend(honest, am);
        vm.warp(block.timestamp + 11); // bid2 expires
        _fill(attacker, Side.SELL, 0.7 ether, 0.3 ether, true); // fills bid1 fully, removes expired bid2
        uint256[] memory ids = new uint256[](2);
        ids[0] = bid1;
        ids[1] = bid2;
        vm.prank(honest);
        clob.cancel(honest, ICLOB.CancelArgs({orderIds: ids}));
        assertEq(clob.getNumBids(), 0);
        assertEq(clob.getNumAsks(), 0);

        for (uint256 i; i < 3; i++) {
            vm.startPrank(us[i]);
            accountManager.withdraw(us[i], base, _bal(us[i], base));
            accountManager.withdraw(us[i], quote, _bal(us[i], quote));
            vm.stopPrank();
        }
        accountManager.collectFees(base, address(this));
        accountManager.collectFees(quote, address(this));
        uint256 dustQ = quoteToken.balanceOf(address(accountManager));
        uint256 dustB = baseToken.balanceOf(address(accountManager));
        emit log_named_uint("quote dust left in AccountManager (wei)", dustQ);
        emit log_named_uint("base dust left in AccountManager (wei)", dustB);
        assertLt(dustQ, 100, "only surplus dust, everyone was paid");
        assertEq(dustB, 0);
    }
}
