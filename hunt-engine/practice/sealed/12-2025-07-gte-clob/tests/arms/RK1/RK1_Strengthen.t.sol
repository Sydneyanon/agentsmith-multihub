// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {BookLib} from "contracts/clob/types/Book.sol";
import {BookRedBlackTreeLib} from "contracts/clob/types/RedBlackTree.sol";
import {Side, Order, OrderId} from "contracts/clob/types/Order.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {FeeTiers} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";

/// Plain ERC20 with configurable decimals (plain ERC20 mock).
contract RK1Dec is ERC20Harness {
    uint8 internal d;

    constructor(uint8 _d) ERC20Harness("DEC", "DEC") {
        d = _d;
    }

    function decimals() public view override returns (uint8) {
        return d;
    }
}

/// Fee-on-transfer plain ERC20 (1% burned per transfer). Not a protocol contract.
contract RK1FOT is ERC20Harness {
    constructor() ERC20Harness("FOT", "FOT") {}

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}

/// Ordinary account contract: posts limits / fills on its own behalf
contract RK1Poster {
    function postBid(ICLOB c, uint256 price, uint256 amt) external {
        c.postLimitOrder(
            address(this),
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
    }

    function postMany(ICLOB c, uint256 n, uint256 startPrice, uint256 tick, uint256 amt) external {
        for (uint256 i; i < n; ++i) {
            this.postBid(c, startPrice + i * tick, amt);
        }
    }

    function sellMany(ICLOB c, uint256 n, uint256 priceLimit, uint256 amt) external {
        for (uint256 i; i < n; ++i) {
            c.postFillOrder(
                address(this),
                ICLOB.PostFillOrderArgs({
                    amount: amt,
                    priceLimit: priceLimit,
                    side: Side.SELL,
                    amountIsBase: true,
                    fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
                })
            );
        }
    }

    function buyManyQuote(ICLOB c, uint256 n, uint256 priceLimit, uint256 quoteAmt) external {
        for (uint256 i; i < n; ++i) {
            c.postFillOrder(
                address(this),
                ICLOB.PostFillOrderArgs({
                    amount: quoteAmt + i,
                    priceLimit: priceLimit,
                    side: Side.BUY,
                    amountIsBase: false,
                    fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
                })
            );
        }
    }
}

/// Runs many placement attempts across several self-controlled posters inside ONE top-level call
contract RK1Controller {
    function run(RK1Poster[] calldata posters, ICLOB c, uint256 attempts, uint256 startPrice, uint256 tick, uint256 amt)
        external
        returns (uint256 ok)
    {
        for (uint256 i; i < attempts; ++i) {
            try posters[i % posters.length].postBid(c, startPrice + i * tick, amt) {
                ok++;
            } catch {}
        }
    }
}

/// Runs a sequence of posters in ONE top-level call (attacker tx)
contract RK1Orch {
    function run(RK1Poster a, uint256 na, uint256 pa, RK1Poster b, uint256 nb, uint256 pb, ICLOB c, uint256 tick, uint256 amt)
        external
    {
        a.postMany(c, na, pa, tick, amt);
        if (nb > 0) b.postMany(c, nb, pb, tick, amt);
    }
}

/// An integrator that walks the ask side as the getNextBiggest natspec documents (MIN = 0 is the end marker)
contract RK1NatspecWalker {
    function askLevels(CLOB c) external view returns (uint256 n) {
        (, uint256 p) = c.getTOB();
        while (p != 0) {
            n++;
            p = c.getNextBiggestPrice(p, Side.SELL);
        }
    }

    /// bids walked down, getNextSmallest natspec says MAX is the end marker
    function bidLevels(CLOB c) external view returns (uint256 n) {
        (uint256 p,) = c.getTOB();
        while (p != type(uint256).max) {
            n++;
            p = c.getNextSmallestPrice(p, Side.BUY);
        }
    }
}

interface IRK1FakeRouter {
    function multicall(bytes[] calldata data) external returns (bytes[] memory results);
}

contract RK1Integrator {
    function callMulticall(address r) external returns (uint256) {
        bytes[] memory res = IRK1FakeRouter(r).multicall(new bytes[](0));
        return res.length;
    }
}

contract RK1StrengthenTest is PoCTestBase {
    uint256 constant TICK = 0.0001 ether;
    uint256 constant MINAMT = 0.005 ether;

    // ------------------------------------------------------------------ helpers
    function _fund(address user, address token, uint256 amt) internal {
        ERC20Harness(token).mint(user, amt);
        vm.startPrank(user);
        ERC20Harness(token).approve(address(accountManager), amt);
        accountManager.deposit(user, token, amt);
        vm.stopPrank();
    }

    function _limit(ICLOB c, address user, Side side, uint256 price, uint256 amt, ICLOB.LimitOrderType t, uint32 ts)
        internal
        returns (ICLOB.PostLimitOrderResult memory r)
    {
        vm.prank(user);
        r = c.postLimitOrder(
            user,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: ts,
                side: side,
                clientOrderId: 0,
                limitOrderType: t
            })
        );
    }

    function _fillT(ICLOB c, address user, Side side, uint256 priceLimit, uint256 amt, bool isBase, ICLOB.FillOrderType t)
        internal
        returns (ICLOB.PostFillOrderResult memory r)
    {
        vm.prank(user);
        r = c.postFillOrder(
            user,
            ICLOB.PostFillOrderArgs({amount: amt, priceLimit: priceLimit, side: side, amountIsBase: isBase, fillOrderType: t})
        );
    }

    function _fill(ICLOB c, address user, Side side, uint256 priceLimit, uint256 amt, bool isBase)
        internal
        returns (ICLOB.PostFillOrderResult memory r)
    {
        return _fillT(c, user, side, priceLimit, amt, isBase, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
    }

    function _cancel(ICLOB c, address user, uint256 id) internal {
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(user);
        c.cancel(user, ICLOB.CancelArgs(ids));
    }

    function _market(address base, address quote, uint256 minAmt, uint256 tick, uint256 lot, uint8 maxTx)
        internal
        returns (ICLOB)
    {
        SettingsParams memory s = SettingsParams({
            owner: address(this),
            maxLimitsPerTx: maxTx,
            minLimitOrderAmountInBase: minAmt,
            tickSize: tick,
            lotSizeInBase: lot
        });
        return ICLOB(clobManager.createMarket(base, quote, s));
    }

    function _countBidLevels(ICLOB c) internal view returns (uint256 n) {
        (uint256 p,) = c.getTOB();
        while (p != 0) {
            n++;
            p = CLOB(address(c)).getNextSmallestPrice(p, Side.BUY);
        }
    }

    function _fullBidBook(address mm, address worst) internal {
        ICLOB c = ICLOB(address(clob));
        _fund(mm, address(quoteToken), 1000 ether);
        _fund(worst, address(quoteToken), 10 ether);
        _limit(c, worst, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        for (uint256 i = 2; i <= 1000; ++i) {
            _limit(c, mm, Side.BUY, i * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        }
        assertEq(_countBidLevels(c), 1000);
    }

    // ================================================================== K-D01 (reopened note)
    /// A head maker order with residual < lot size cannot arise: every fill path subtracts lot multiples from a
    /// lot-multiple order, and amends assert lot compliance. Matching is never blocked by a maker residual.
    function test_KD01_makerResidualAlwaysLotMultiple() external {
        RK1Dec b = new RK1Dec(18);
        RK1Dec q = new RK1Dec(18);
        uint256 LOT = 1e15;
        ICLOB c = _market(address(b), address(q), 5e15, 1e14, LOT, 20);
        address maker = makeAddr("maker");
        address taker = makeAddr("taker");
        _fund(maker, address(b), 1 ether);
        _fund(maker, address(q), 1 ether);
        _fund(taker, address(q), 10 ether);
        _fund(taker, address(b), 10 ether);

        uint256 id = _limit(c, maker, Side.SELL, 1 ether, 5e15, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        // base-denominated, non-lot amount: 1 lot traded
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, 1 ether, 1.5e15 + 123, true);
        assertEq(uint256(r.baseTokenAmountTraded), 1e15);
        assertEq(c.getOrder(id).amount, 4e15);
        // quote-denominated, non-lot amount: 1 lot traded
        r = _fill(c, taker, Side.BUY, 1 ether, 1.7e15 + 77, false);
        assertEq(uint256(r.baseTokenAmountTraded), 1e15);
        assertEq(c.getOrder(id).amount, 3e15);
        assertEq(c.getOrder(id).amount % LOT, 0, "residual is a lot multiple");
        // amend to a non-lot amount is refused
        vm.prank(maker);
        vm.expectRevert(BookLib.LotSizeInvalid.selector);
        c.amend(
            maker,
            ICLOB.AmendArgs({
                orderId: id,
                amountInBase: 5.5e15 + 1,
                price: 1 ether,
                cancelTimestamp: 0,
                side: Side.SELL,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        // a sub-lot TAKER amount trades nothing (the taker's own dust), the maker order is untouched
        vm.prank(taker);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        c.postFillOrder(
            taker,
            ICLOB.PostFillOrderArgs({
                amount: 0.5e15,
                priceLimit: 1 ether,
                side: Side.BUY,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            })
        );
        // bid side: non-lot sell leaves a lot-multiple bid
        uint256 bidId = _limit(c, maker, Side.BUY, 0.5 ether, 5e15, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        _fill(c, taker, Side.SELL, 0.5 ether, 2.3e15, true);
        assertEq(c.getOrder(bidId).amount, 3e15, "bid residual 3 lots");
        // the head order is always fully matchable: sweeping both sides empties the book
        r = _fill(c, taker, Side.BUY, 1 ether, 10e15, true);
        assertEq(uint256(r.baseTokenAmountTraded), 3e15, "full ask residual matched, nothing blocked");
        _fill(c, taker, Side.SELL, 0.5 ether, 10e15, true);
        assertEq(c.getNumAsks(), 0);
        assertEq(c.getNumBids(), 0);
    }

    // ================================================================== K-01
    /// Concrete cost of levels above the cap: gas of an honest maker's post at 1001 levels vs at 2001 levels.
    function test_K01_costOfLevelsAboveCap() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0];
        address mm2 = users[1];
        address victim = users[3];
        address attacker = makeAddr("attacker");
        _fund(mm, address(quoteToken), 1000 ether);
        _fund(mm2, address(quoteToken), 1000 ether);
        _fund(attacker, address(quoteToken), 10 ether);
        _fund(victim, address(quoteToken), 10 ether);
        _limit(c, mm, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, mm2, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        for (uint256 i = 2; i <= 1000; ++i) {
            _limit(c, mm, Side.BUY, i * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        }
        _limit(c, attacker, Side.BUY, 1001 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(_countBidLevels(c), 1001);

        uint256 snap = vm.snapshotState();
        uint256 g = gasleft();
        _limit(c, victim, Side.BUY, 3000 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        uint256 gasAt1001 = g - gasleft();
        vm.revertToState(snap);

        uint256 aq0 = accountManager.getAccountBalance(attacker, address(quoteToken));
        for (uint256 i = 1002; i <= 2001; ++i) {
            _limit(c, attacker, Side.BUY, i * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        }
        assertEq(_countBidLevels(c), 2001, "2001 levels on a side capped at 1000");
        uint256 locked = aq0 - accountManager.getAccountBalance(attacker, address(quoteToken));

        g = gasleft();
        _limit(c, victim, Side.BUY, 3000 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        uint256 gasAt2001 = g - gasleft();

        emit log_named_uint("victim new-level post gas at 1001 levels", gasAt1001);
        emit log_named_uint("victim new-level post gas at 2001 levels", gasAt2001);
        emit log_named_uint("attacker quote locked for 1000 extra levels (wei, refundable)", locked);
        // the extra levels cost an honest maker only O(log n) tree gas
        assertLt(gasAt2001, gasAt1001 + 20_000, "1000 extra levels add < 20k gas to an honest post");
    }

    // ================================================================== K-03
    /// Realistic ETH/USDC-like market: 18-dec base, 6-dec quote, lot 0.001 base, tick 0.01 quote.
    /// Every crossing GTC limit order over a 20x20 grid of prices around 2000 and sizes 0.010-0.029 base is run on
    /// chain; the share reverting ZeroCostTrade is measured (the same trade as a fill order succeeds).
    function test_K03_shareOfCrossingLimitsReverting() external {
        RK1Dec weth18 = new RK1Dec(18);
        RK1Dec usdc6 = new RK1Dec(6);
        ICLOB c = _market(address(weth18), address(usdc6), 1e16, 1e4, 1e15, 20);
        address maker = users[0];
        address taker = makeAddr("taker");
        _fund(maker, address(weth18), 100 ether);
        _fund(taker, address(usdc6), 1e12);

        uint256 total;
        uint256 reverted;
        for (uint256 pj; pj < 20; ++pj) {
            uint256 price = 2000e6 + pj * 1234e4;
            for (uint256 k = 10; k < 30; ++k) {
                uint256 amt = k * 1e15;
                (bool rev, bool predicted) = _tryCross(c, maker, taker, price, amt);
                assertEq(rev, predicted, "revert exactly when base & quote == 0");
                total++;
                if (rev) reverted++;
            }
        }
        emit log_named_uint("crossing GTC limit orders tried", total);
        emit log_named_uint("reverted ZeroCostTrade", reverted);
        emit log_named_uint("share reverting (basis points)", reverted * 10_000 / total);
        assertGt(reverted, 0, "valid crossing limit orders revert on a realistic market");

        // wider arithmetic sweep with the exact protocol formula (no chain calls): 200 prices x 200 sizes
        uint256 t2;
        uint256 r2;
        for (uint256 pj; pj < 200; ++pj) {
            uint256 price = 1500e6 + pj * 2531e4;
            for (uint256 k = 10; k < 210; ++k) {
                uint256 amt = k * 1e15;
                uint256 q = amt * price / 1e18;
                t2++;
                if (amt != q && amt & q == 0) r2++;
            }
        }
        emit log_named_uint("formula sweep combos", t2);
        emit log_named_uint("formula sweep share reverting (basis points)", r2 * 10_000 / t2);
    }

    function _tryCross(ICLOB c, address maker, address taker, uint256 price, uint256 amt)
        internal
        returns (bool rev, bool predicted)
    {
        uint256 q = amt * price / 1e18;
        predicted = amt != q && amt & q == 0;
        uint256 snap = vm.snapshotState();
        _limit(c, maker, Side.SELL, price, amt, ICLOB.LimitOrderType.POST_ONLY, 0);
        vm.prank(taker);
        try c.postLimitOrder(
            taker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        ) {
            rev = false;
        } catch (bytes memory err) {
            assertEq(bytes4(err), CLOB.ZeroCostTrade.selector);
            rev = true;
        }
        vm.revertToState(snap);
    }

    // ================================================================== K-04
    /// The market falls to 0.5 a week after the maker's requested expiry. A seller posts an ordinary GTC ask at the
    /// new market price 0.5. With the expiry honoured, the ask removes the expired bid (refund) and rests at 0.5.
    /// With the ignored expiry, the ask crosses the maker's stale bid and the maker buys 2 base at 1.0.
    /// Maker value marked at the 0.5 market, compared between the two.
    function test_K04_staleFillAfterMarketMoveCostsMaker() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address seller = makeAddr("seller");
        _fund(maker, address(quoteToken), 10 ether);
        _fund(seller, address(baseToken), 2 ether);

        uint256 honoured;
        {
            uint256 snap = vm.snapshotState();
            uint256 hid = _limit(
                c, maker, Side.BUY, 1 ether, 2 ether, ICLOB.LimitOrderType.POST_ONLY, uint32(block.timestamp + 1 hours)
            ).orderId;
            vm.warp(block.timestamp + 7 days);
            ICLOB.PostLimitOrderResult memory hr =
                _limit(c, seller, Side.SELL, 0.5 ether, 2 ether, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED, 0);
            assertEq(hr.baseTokenAmountTraded, 0, "honoured: expired bid removed, seller trades nothing at 1.0");
            assertEq(c.getOrder(hid).owner, address(0));
            honoured = _valueAt(maker, 0.5 ether);
            vm.revertToState(snap);
        }

        uint256 id = _limit(c, maker, Side.BUY, 1 ether, 1 ether, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        vm.prank(maker);
        c.amend(
            maker,
            ICLOB.AmendArgs({
                orderId: id,
                amountInBase: 2 ether,
                price: 1 ether,
                cancelTimestamp: uint32(block.timestamp + 1 hours),
                side: Side.BUY,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        assertEq(c.getOrder(id).cancelTimestamp, 0);
        vm.warp(block.timestamp + 7 days);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, seller, Side.SELL, 0.5 ether, 2 ether, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED, 0);
        assertEq(uint256(-r.baseTokenAmountTraded), 2 ether, "stale bid fills 2 base at 1.0");
        uint256 stale = _valueAt(maker, 0.5 ether);

        emit log_named_uint("maker value at 0.5 market, expiry honoured (quote wei)", honoured);
        emit log_named_uint("maker value at 0.5 market, stale order filled (quote wei)", stale);
        emit log_named_uint("maker loss (quote wei)", honoured - stale);
        emit log_named_uint("seller quote received for 2 base (wei)", accountManager.getAccountBalance(seller, address(quoteToken)));
        assertEq(honoured, 10 ether, "honoured: maker keeps 10 quote");
        assertGt(honoured - stale, 0.99 ether, "maker loses > 0.99 quote (~10% of 10-quote deposit) vs expiry honoured");
    }

    function _valueAt(address who, uint256 px) internal view returns (uint256) {
        return accountManager.getAccountBalance(who, address(quoteToken))
            + accountManager.getAccountBalance(who, address(baseToken)) * px / 1 ether;
    }

    // ================================================================== K-S02
    /// The counter lives in transient storage of the market: an attacker's transaction cannot reach a victim's
    /// separate transaction. Attacker tx: max limits itself + an exempt contract places 50; victim tx right after: 2 ok.
    function test_KS02_attackerTxCannotBlockVictimTx() external {
        ICLOB c = ICLOB(address(clob)); // maxLimitsPerTx = 2
        RK1Poster attacker = new RK1Poster();
        RK1Poster exempt = new RK1Poster();
        address[] memory a = new address[](1);
        a[0] = address(exempt);
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(a, t);
        address victim = makeAddr("victim"); // ordinary EOA
        _fund(address(attacker), address(quoteToken), 10 ether);
        _fund(address(exempt), address(quoteToken), 10 ether);
        _fund(victim, address(quoteToken), 10 ether);
        RK1Orch o = new RK1Orch();
        // attacker tx (one top-level call): exempt places 50, attacker places 0 more (budget already used)
        o.run(exempt, 50, TICK, attacker, 0, 0, c, TICK, MINAMT);
        // a second attacker tx exhausting its own budget
        o.run(attacker, 2, 100 * TICK, attacker, 0, 0, c, TICK, MINAMT);
        // the victim's own next transaction (same block) places its full budget
        _limit(c, victim, Side.BUY, 200 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, victim, Side.BUY, 201 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(c.getLimit(200 * TICK, Side.BUY).numOrders, 1);
        assertEq(c.getLimit(201 * TICK, Side.BUY).numOrders, 1);
        // (inside ONE call the victim is limited to its own budget only; nothing carries over between transactions)
    }

    // ================================================================== K-S03
    /// Without an exempt caller the counter never exceeds maxLimitsPerTx, so it can never reach 256 and wrap:
    /// 300 attempts across 10 self-controlled contracts in one tx place exactly maxLimitsPerTx (2), and on a market
    /// configured with the uint8 maximum (255) exactly 255.
    function test_KS03_noWrapWithoutExemptHelp() external {
        ICLOB c = ICLOB(address(clob)); // max 2
        RK1Poster[] memory ps = new RK1Poster[](10);
        for (uint256 i; i < 10; ++i) {
            ps[i] = new RK1Poster();
            _fund(address(ps[i]), address(quoteToken), 10 ether);
        }
        RK1Controller ctl = new RK1Controller();
        uint256 ok = ctl.run(ps, c, 300, TICK, TICK, MINAMT);
        assertEq(ok, 2, "300 attempts by 10 non-exempt accounts in one tx: exactly 2 placed");

        RK1Dec b = new RK1Dec(18);
        RK1Dec q = new RK1Dec(18);
        ICLOB c255 = _market(address(b), address(q), MINAMT, TICK, 1, 255);
        RK1Poster[] memory ps2 = new RK1Poster[](3);
        for (uint256 i; i < 3; ++i) {
            ps2[i] = new RK1Poster();
            _fund(address(ps2[i]), address(q), 100 ether);
        }
        uint256 ok2 = ctl.run(ps2, c255, 300, TICK, TICK, MINAMT);
        assertEq(ok2, 255, "max 255: exactly 255 placed, the counter never reaches 256 without an exempt caller");
    }

    // ================================================================== K-S04
    /// Drift direction and size: 50 partial fills of a bid in ONE tx, then 50 odd quote-denominated buys of an ask
    /// in ONE tx; after cancelling, held - owed is measured. It is never negative and <= 1 wei per partial fill;
    /// every account withdraws its full balance.
    function test_KS04_driftNeverNegativeAndBounded() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address maker2 = users[2];
        RK1Poster seller = new RK1Poster();
        RK1Poster buyer = new RK1Poster();
        _fund(maker, address(quoteToken), 10 ether);
        _fund(maker2, address(baseToken), 10 ether);
        _fund(address(seller), address(baseToken), 1 ether);
        _fund(address(buyer), address(quoteToken), 1 ether);
        uint256 price = 0.3333 ether;
        uint256 bidId = _limit(c, maker, Side.BUY, price, 1 ether + 7, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        uint256 askId = _limit(c, maker2, Side.SELL, price + TICK, 1 ether + 7, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;

        uint256 g = gasleft();
        seller.sellMany(c, 50, price, 0.001 ether + 1);
        uint256 gasUsed = g - gasleft();
        buyer.buyManyQuote(c, 50, price + TICK, 0.0003 ether + 13);
        _cancel(c, maker, bidId);
        _cancel(c, maker2, askId);
        assertEq(c.getNumBids() + c.getNumAsks(), 0);

        uint256 qHeld = quoteToken.balanceOf(address(accountManager));
        uint256 qOwed = _owed(address(quoteToken), maker, maker2, address(seller), address(buyer));
        uint256 bHeld = baseToken.balanceOf(address(accountManager));
        uint256 bOwed = _owed(address(baseToken), maker, maker2, address(seller), address(buyer));
        emit log_named_uint("quote surplus after 100 partial fills (wei)", qHeld - qOwed);
        emit log_named_uint("base surplus (wei)", bHeld - bOwed);
        emit log_named_uint("gas for the 50-fill tx", gasUsed);
        assertGe(qHeld, qOwed, "never owed > held");
        assertLe(qHeld - qOwed, 50, "<= 1 wei per partial fill of the bid");
        assertEq(bHeld, bOwed, "base exact");
        // everyone withdraws in full
        _withdrawAll(maker);
        _withdrawAll(maker2);
        _withdrawAll(address(seller));
        _withdrawAll(address(buyer));
    }

    function _owed(address token, address a, address b2, address c2, address d) internal view returns (uint256) {
        return accountManager.getAccountBalance(a, token) + accountManager.getAccountBalance(b2, token)
            + accountManager.getAccountBalance(c2, token) + accountManager.getAccountBalance(d, token)
            + accountManager.getUnclaimedFees(token);
    }

    function _withdrawAll(address who) internal {
        uint256 q = accountManager.getAccountBalance(who, address(quoteToken));
        uint256 bb = accountManager.getAccountBalance(who, address(baseToken));
        vm.startPrank(who);
        if (q > 0) accountManager.withdraw(who, address(quoteToken), q);
        if (bb > 0) accountManager.withdraw(who, address(baseToken), bb);
        vm.stopPrank();
    }

    // ================================================================== K-S05
    /// The evicted maker's refund is credited and fully withdrawable: only the event is missing.
    function test_KS05_evictionRefundWithdrawable() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0];
        address worst = users[1];
        address newcomer = makeAddr("newcomer");
        _fullBidBook(mm, worst);
        _fund(newcomer, address(quoteToken), 10 ether);
        _limit(c, newcomer, Side.BUY, 1001 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(accountManager.getAccountBalance(worst, address(quoteToken)), 10 ether, "refund credited");
        vm.prank(worst);
        accountManager.withdraw(worst, address(quoteToken), 10 ether);
        assertEq(quoteToken.balanceOf(worst), 10 ether, "evicted maker withdraws all 10 quote");
    }

    // ================================================================== K-S06
    /// Funds cannot be lost through the fallback: value-bearing unknown calls revert (non-payable fallback), and a
    /// typed integrator call that expects a return value reverts on the empty return. Only void calls are no-ops.
    function test_KS06_fallbackCannotSwallowValueOrTypedCalls() external {
        address user = makeAddr("user");
        vm.deal(user, 1 ether);
        vm.prank(user);
        (bool ok,) = address(router).call{value: 1 ether}(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertFalse(ok, "unknown selector with ETH reverts");
        assertEq(user.balance, 1 ether);
        RK1Integrator integ = new RK1Integrator();
        vm.expectRevert();
        integ.callMulticall(address(router));
        // void call: silent no-op (the original finding); nothing moves
        vm.prank(user);
        (ok,) = address(router).call(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertTrue(ok);
        // OTHER (receive, not fallback): plain ETH sent to the router is accepted and has no way out
        vm.prank(user);
        (ok,) = address(router).call{value: 0.1 ether}("");
        assertTrue(ok, "plain ETH accepted by receive()");
        assertEq(address(router).balance, 0.1 ether, "ETH sits in the router; no function sends router ETH out");
    }

    // ================================================================== K-S07
    /// An ordinary GTC limit bid at the same price clears the expired ask and rests; post-only orders work again.
    /// (A fill order alone cannot clear it: removing only expired orders trades 0 and reverts ZeroCostTrade.)
    function test_KS07_gtcClearsExpiredAsk() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address bidder = users[1];
        address other = users[2];
        _fund(maker, address(baseToken), 1 ether);
        _fund(bidder, address(quoteToken), 10 ether);
        _fund(other, address(quoteToken), 10 ether);
        _limit(c, maker, Side.SELL, 1 ether, 0.01 ether, ICLOB.LimitOrderType.POST_ONLY, uint32(block.timestamp + 10));
        vm.warp(block.timestamp + 100);
        vm.prank(bidder);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        c.postLimitOrder(
            bidder,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 0.01 ether,
                price: 1 ether,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        // IOC fill hitting only the expired ask: ZeroCostTrade, removal rolled back
        vm.prank(bidder);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        c.postFillOrder(
            bidder,
            ICLOB.PostFillOrderArgs({
                amount: 0.01 ether,
                priceLimit: 1 ether,
                side: Side.BUY,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            })
        );
        // GTC limit bid at the blocked price: clears the expired ask and rests as a maker bid, trades nothing
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, bidder, Side.BUY, 1 ether, 0.01 ether, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED, 0);
        assertEq(r.amountPostedInBase, 0.01 ether, "bid rests");
        assertEq(r.baseTokenAmountTraded, 0);
        (uint256 bestBid, uint256 bestAsk) = c.getTOB();
        assertEq(bestAsk, type(uint256).max, "expired ask gone");
        assertEq(bestBid, 1 ether);
        assertEq(accountManager.getAccountBalance(maker, address(baseToken)), 1 ether, "expired maker refunded");
        // post-only makers are free again, at and below the old price
        _limit(c, other, Side.BUY, 1 ether, 0.01 ether, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, other, Side.BUY, 0.9 ether, 0.01 ether, ICLOB.LimitOrderType.POST_ONLY, 0);
        // the attacker cannot re-block: a new ask at <= best bid is post-only-refused or simply fills
        vm.prank(maker);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        c.postLimitOrder(
            maker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 0.01 ether,
                price: 1 ether,
                cancelTimestamp: uint32(block.timestamp + 10),
                side: Side.SELL,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
    }

    // ================================================================== K-S08
    /// One attempt at a lot-size-caused user loss on a market with a coarse lot (0.01 base): IOC fills with non-lot
    /// amounts charge only the filled lots; nothing is lost. Recorded OTHER: a quote-denominated FOK whose only
    /// unfilled remainder is sub-lot dust reverts FOKOrderNotFilled when the dust falls at a level boundary.
    function test_KS08_lotSizeAttempt() external {
        RK1Dec b = new RK1Dec(18);
        RK1Dec q = new RK1Dec(18);
        ICLOB c = _market(address(b), address(q), 1e16, 1e14, 1e16, 20);
        address maker = users[0];
        address taker = makeAddr("taker");
        _fund(maker, address(b), 10 ether);
        _fund(taker, address(q), 10 ether);
        _limit(c, maker, Side.SELL, 1 ether, 5e16, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, maker, Side.SELL, 1.0001 ether, 5e16, ICLOB.LimitOrderType.POST_ONLY, 0);
        uint256 q0 = accountManager.getAccountBalance(taker, address(q));
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, 1 ether, 5.5e16, true);
        assertEq(uint256(r.baseTokenAmountTraded), 5e16);
        assertEq(q0 - accountManager.getAccountBalance(taker, address(q)), 5e16, "charged only for filled lots");

        // rebuild level 1; FOK quote-denominated for level-1 worth + 0.5 lot of quote: only sub-lot dust unfilled
        _limit(c, maker, Side.SELL, 1 ether, 5e16, ICLOB.LimitOrderType.POST_ONLY, 0);
        vm.prank(taker);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        c.postFillOrder(
            taker,
            ICLOB.PostFillOrderArgs({
                amount: 5e16 + 0.5e16,
                priceLimit: 2 ether,
                side: Side.BUY,
                amountIsBase: false,
                fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
            })
        );
        // a FOK whose sub-lot dust falls inside level 1 (partial maker fill) succeeds: dust absorbed, not charged
        r = _fillT(c, taker, Side.BUY, 2 ether, 4.5e16, false, ICLOB.FillOrderType.FILL_OR_KILL);
        assertEq(uint256(r.baseTokenAmountTraded), 4e16);
        assertEq(CLOB(address(c)).getLotSizeInBase(), 1e16);
    }

    // ================================================================== K-S09
    /// Largest possible zero-quote match: at the lowest price (1 tick = 1e-4) a third-party maker's residual of
    /// 9999 wei base is taken for 0 quote; its fair value is 0.9999 quote wei. r * price < 1e18 bounds every such
    /// match below 1 quote wei, and the victim's order is consumed, so it cannot be repeated on it.
    function test_KS09_zeroQuoteMatchBoundedBelowOneQuoteWei() external {
        ICLOB c = ICLOB(abCLOB); // quote tokenA, base tokenB, tick 1e14, min 5e15, lot 1
        address victim = makeAddr("victimMaker");
        address attacker = makeAddr("attacker");
        _fund(victim, address(tokenB), 1 ether);
        _fund(attacker, address(tokenA), 1 ether);
        _fund(attacker, address(tokenB), 1 ether);
        uint256 vid = _limit(c, victim, Side.SELL, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        uint256 aq0 = accountManager.getAccountBalance(attacker, address(tokenA));
        // fair partial fill leaving 9999 wei
        _fill(c, attacker, Side.BUY, TICK, MINAMT - 9999, true);
        assertEq(c.getOrder(vid).amount, 9999);
        uint256 vq1 = accountManager.getAccountBalance(victim, address(tokenA));
        _limit(c, attacker, Side.SELL, 2 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        ICLOB.PostFillOrderResult memory r = _fill(c, attacker, Side.BUY, 2 * TICK, MINAMT + 9999, true);
        assertEq(uint256(r.baseTokenAmountTraded), MINAMT + 9999);
        assertEq(accountManager.getAccountBalance(victim, address(tokenA)), vq1, "victim got 0 quote for 9999 wei base");
        assertEq(c.getOrder(vid).amount, 0, "victim order consumed: cannot be repeated");
        // fair value of the free base, in quote wei *1e4 (0.9999 wei)
        assertEq(uint256(9999) * TICK * 1e4 / 1 ether, 9999, "fair value 0.9999 quote wei < 1");
        uint256 attackerSpent = aq0 - accountManager.getAccountBalance(attacker, address(tokenA));
        emit log_named_uint("attacker net quote spent incl. fees (wei)", attackerSpent);
        emit log_named_uint("victim value lost (quote wei x1e4)", 9999);
    }

    // ================================================================== K-S11
    /// No README line supports FOT tokens; deposits need no listing, so a FOT balance only arises if a user
    /// deposits an unlisted FOT token itself.
    function test_KS11_unlistedFotDepositAccepted() external {
        RK1FOT fot = new RK1FOT();
        assertEq(clobManager.getMarketAddress(address(fot), address(tokenA)), address(0), "no market for FOT");
        address victim = makeAddr("victim");
        fot.mint(victim, 100 ether);
        vm.startPrank(victim);
        fot.approve(address(accountManager), 100 ether);
        accountManager.deposit(victim, address(fot), 100 ether);
        vm.stopPrank();
        assertEq(accountManager.getAccountBalance(victim, address(fot)), 100 ether);
        assertEq(fot.balanceOf(address(accountManager)), 99 ether);
    }

    // ================================================================== K-S12
    /// An operator never granted ADMIN or the role, or after full disapproval, cannot act; withdrawals by any
    /// operator always pay the account itself.
    function test_KS12_noRoleNoAction() external {
        address owner_ = makeAddr("owner");
        address op = makeAddr("operator");
        _fund(owner_, address(tokenA), 10 ether);
        uint256 CLOB_FILL = 1 << 1;
        uint256 CLOB_LIMIT = 1 << 2;
        uint256 SPOT_DEPOSIT = 1 << 3;
        uint256 SPOT_WITHDRAW = 1 << 4;
        // granted every role except withdraw and ADMIN
        vm.prank(owner_);
        accountManager.approveOperator(op, CLOB_FILL | CLOB_LIMIT | SPOT_DEPOSIT);
        vm.prank(op);
        vm.expectRevert(bytes4(keccak256("OperatorDoesNotHaveRole()")));
        accountManager.withdraw(owner_, address(tokenA), 1 ether);
        // ADMIN + all, then everything disapproved
        vm.prank(owner_);
        accountManager.approveOperator(op, 1 | SPOT_WITHDRAW);
        vm.prank(owner_);
        accountManager.disapproveOperator(op, type(uint256).max);
        assertEq(accountManager.getOperatorRoleApprovals(owner_, op), 0);
        vm.prank(op);
        vm.expectRevert(bytes4(keccak256("OperatorDoesNotHaveRole()")));
        accountManager.withdraw(owner_, address(tokenA), 1 ether);
        vm.prank(op);
        vm.expectRevert(bytes4(keccak256("OperatorDoesNotHaveRole()")));
        ICLOB(abCLOB).postLimitOrder(
            owner_,
            ICLOB.PostLimitOrderArgs({
                amountInBase: MINAMT,
                price: TICK,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        assertEq(accountManager.getAccountBalance(owner_, address(tokenA)), 10 ether);
        assertEq(tokenA.balanceOf(op), 0);
    }

    // ================================================================== K-S13
    /// Only the CLOBManager (FEE_TIER_SETTER / owner) can set tiers; an untrusted account cannot reach tier TWO.
    function test_KS13_untrustedCannotSetTier() external {
        address attacker = makeAddr("attacker");
        address[] memory a = new address[](1);
        a[0] = attacker;
        FeeTiers[] memory t = new FeeTiers[](1);
        t[0] = FeeTiers.TWO;
        vm.prank(attacker);
        vm.expectRevert(); // Unauthorized (OwnableRoles)
        clobManager.setAccountFeeTiers(a, t);
        vm.prank(attacker);
        vm.expectRevert(AccountManager.CLOBManagerUnauthorized.selector);
        accountManager.setSpotAccountFeeTier(attacker, FeeTiers.TWO);
        vm.prank(attacker);
        vm.expectRevert(AccountManager.CLOBManagerUnauthorized.selector);
        accountManager.setSpotAccountFeeTiers(a, t);
        assertEq(uint256(accountManager.getFeeTier(attacker)), uint256(FeeTiers.ZERO));
    }

    // ================================================================== K-S15
    /// An integrator walking the book with the end markers the natspec documents (MIN for getNextBiggest, MAX for
    /// getNextSmallest) always reverts NodeKeyInvalid; the protocol's own getNextOrders is unaffected.
    function test_KS15_natspecIntegratorReverts() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        _fund(maker, address(baseToken), 1 ether);
        _fund(maker, address(quoteToken), 10 ether);
        uint256 a1 = _limit(c, maker, Side.SELL, 1 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        _limit(c, maker, Side.SELL, 2 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, maker, Side.BUY, 0.5 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, maker, Side.BUY, 0.4 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        RK1NatspecWalker w = new RK1NatspecWalker();
        vm.expectRevert(BookRedBlackTreeLib.NodeKeyInvalid.selector);
        w.askLevels(CLOB(address(c)));
        vm.expectRevert(BookRedBlackTreeLib.NodeKeyInvalid.selector);
        w.bidLevels(CLOB(address(c)));
        // protocol view is fine
        Order[] memory os = CLOB(address(c)).getNextOrders(a1, 5);
        assertEq(os[0].price, 1 ether);
        assertEq(os[1].price, 2 ether);
        assertEq(OrderId.unwrap(os[2].id), 0, "walk stops after the last ask");
    }

    // ================================================================== K-S16
    /// Repeated eviction of a victim at the worst level: with the bug (post at an EXISTING level + cancel) and with
    /// the intended path (post at a NEW better level + cancel) the attacker evicts the victim at the same cost
    /// (gas only, capital returned). The bug adds no capability; the victim is refunded in full each time.
    function test_KS16_sameGriefWithoutBug() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0];
        address victim = users[1];
        address attacker = makeAddr("attacker");
        _fullBidBook(mm, victim);
        _fund(attacker, address(quoteToken), 10 ether);
        uint256 a0 = accountManager.getAccountBalance(attacker, address(quoteToken));

        // bug path: join existing level 500, evicts the victim's worst-level order, then cancel
        uint256 id = _limit(c, attacker, Side.BUY, 500 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        assertEq(c.getLimit(TICK, Side.BUY).numOrders, 0, "victim evicted (bug path)");
        _cancel(c, attacker, id);
        assertEq(accountManager.getAccountBalance(victim, address(quoteToken)), 10 ether, "victim refunded in full");
        // victim re-posts (book has room: 999 levels)
        _limit(c, victim, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(_countBidLevels(c), 1000);

        // intended path: a NEW level (1001 ticks) evicts the worst order too, then cancel
        id = _limit(c, attacker, Side.BUY, 1001 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        assertEq(c.getLimit(TICK, Side.BUY).numOrders, 0, "victim evicted (intended path)");
        _cancel(c, attacker, id);
        assertEq(_countBidLevels(c), 999);
        assertEq(accountManager.getAccountBalance(victim, address(quoteToken)), 10 ether, "victim refunded in full");
        assertEq(accountManager.getAccountBalance(attacker, address(quoteToken)), a0, "attacker capital back: gas only");
    }
}
