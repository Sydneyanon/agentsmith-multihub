// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Reviewer A practice tests. Real protocol contracts from the contest test base (CLOBTestBase):
// AccountManager, CLOBManager, CLOB (beacon proxy). Only the ERC20 tokens are test harnesses.
// No vm.store, no admin calls after setUp. Attackers act through their own account only.

import {CLOBTestBase} from "test/clob/utils/CLOBTestBase.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {Limit} from "contracts/clob/types/Book.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {PackedFeeRates, PackedFeeRatesLib} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";

contract FeeHarnessA {
    function getFeeAt(uint16[] memory fees, uint256 i) external pure returns (uint16) {
        PackedFeeRates p = PackedFeeRatesLib.packFeeRates(fees);
        return PackedFeeRatesLib.getFeeAt(p, i);
    }
}

contract ReviewA is CLOBTestBase {
    address attacker = makeAddr("attackerA");
    address honest = makeAddr("honestA");

    function _fund(address user, address token, uint256 amount) internal {
        ERC20Harness(token).mint(user, amount);
        vm.startPrank(user);
        ERC20Harness(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _limit(address user, Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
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
        return clob.postLimitOrder(user, args);
    }

    function _countAskLevels() internal view returns (uint256 n) {
        (, uint256 p) = clob.getTOB();
        if (p == type(uint256).max) return 0;
        while (p != type(uint256).max) {
            n++;
            p = clob.getNextBiggestPrice(p, Side.SELL);
        }
    }

    // ---------------------------------------------------------------------------------------------
    // A-01: maxNumLimitsPerSide cap uses `size() == max`. When the worst level holds 2+ orders, the
    // eviction removes one order but not the level, the new level is inserted (size = max + 1), and
    // from then on the `==` check never fires again: the per-side level cap is gone for good.
    // ---------------------------------------------------------------------------------------------
    function test_A01_levelCapBypassedAfterOneEviction() public {
        uint256 maxLevels = clob.maxNumLimitsPerSide(); // 1000 in the contest test base
        uint256 amt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE;
        address mm = users[0];
        _fund(mm, address(baseToken), amt * (maxLevels + 1));
        uint256 worst = 2 ether + (maxLevels - 1) * TICK_SIZE;
        // two orders at the (future) worst level, placed before the book is full (any users)
        _limit(mm, Side.SELL, amt, worst, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _limit(mm, Side.SELL, amt, worst, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        for (uint256 i; i < maxLevels - 1; i++) {
            _limit(mm, Side.SELL, amt, 2 ether + i * TICK_SIZE, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        }
        assertEq(_countAskLevels(), maxLevels, "book full");

        // attacker (not max-limit exempt) posts one better ask -> one eviction, but level stays
        uint256 n = 6;
        _fund(attacker, address(baseToken), amt * n);
        _limit(attacker, Side.SELL, amt, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(_countAskLevels(), maxLevels + 1, "levels now exceed cap");

        // every further new level is added with no eviction at all
        uint256 numAsksBefore = clob.getNumAsks();
        for (uint256 i = 1; i < n; i++) {
            _limit(attacker, Side.SELL, amt, 1 ether + i * TICK_SIZE, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        }
        assertEq(_countAskLevels(), maxLevels + n, "cap permanently bypassed");
        assertEq(clob.getNumAsks(), numAsksBefore + (n - 1), "no order was evicted");
        Limit memory w = clob.getLimit(worst, Side.SELL);
        assertEq(w.numOrders, 1, "worst level still alive");
    }

    // Control for A-01 sub-point: with the book full, an order at an EXISTING price still evicts the
    // worst order although it adds no level.
    function test_A01b_evictionWhenNoNewLevelNeeded() public {
        uint256 maxLevels = clob.maxNumLimitsPerSide();
        uint256 amt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE;
        address mm = users[0];
        _fund(mm, address(baseToken), amt * maxLevels);
        for (uint256 i; i < maxLevels; i++) {
            _limit(mm, Side.SELL, amt, 2 ether + i * TICK_SIZE, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        }
        uint256 worst = 2 ether + (maxLevels - 1) * TICK_SIZE;
        _fund(attacker, address(baseToken), amt);
        // attacker joins the existing best level 2 ether: no new level is needed
        _limit(attacker, Side.SELL, amt, 2 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 0, "worst order evicted for nothing");
        assertEq(_countAskLevels(), maxLevels - 1, "book now below cap");
    }

    // ---------------------------------------------------------------------------------------------
    // A-02: minLimitOrderAmountInBase is only checked at placement. A maker can post a min-size ask
    // at a fresh price inside the spread and buy back all but 1 wei of it with a fill order, leaving
    // a 1-wei order resting on the book while recovering almost all capital.
    // ---------------------------------------------------------------------------------------------
    function test_A02_minOrderSizeBypassedBySelfFill() public {
        uint256 minAmt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE; // 0.005 ether
        uint256 levels = 5; // each call below is its own transaction (forge clears transient storage per call)
        _fund(attacker, address(baseToken), minAmt * levels);
        _fund(attacker, address(quoteToken), 1 ether);
        uint256[] memory ids = new uint256[](levels);
        for (uint256 i; i < levels; i++) {
            uint256 price = 1 ether - i * TICK_SIZE; // each new dust level becomes the best ask
            ICLOB.PostLimitOrderResult memory r =
                _limit(attacker, Side.SELL, minAmt, price, 0, ICLOB.LimitOrderType.POST_ONLY);
            ids[i] = r.orderId;
            ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
                amount: minAmt - 1,
                priceLimit: price,
                side: Side.BUY,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            });
            vm.prank(attacker);
            clob.postFillOrder(attacker, f);
        }
        for (uint256 i; i < levels; i++) {
            Order memory o = clob.getOrder(ids[i]);
            assertEq(o.owner, attacker);
            assertEq(o.amount, 1, "1 wei order rests on book");
            assertLt(o.amount, minAmt, "below minLimitOrderAmountInBase");
        }
        assertEq(_countAskLevels(), levels);
        // capital locked in the book is 2 wei of base instead of 2 * 0.005 ether
        (, uint256 baseOi) = clob.getOpenInterest();
        assertEq(baseOi, levels);
        emit log_named_uint("attacker base back in account", accountManager.getAccountBalance(attacker, address(baseToken)));
        emit log_named_uint("attacker quote left", accountManager.getAccountBalance(attacker, address(quoteToken)));
    }

    // ---------------------------------------------------------------------------------------------
    // A-03: _processLimitBidOrder/_processLimitAskOrder test `base & quote == 0` (bitwise AND) as a
    // zero-amount check. A valid crossing limit order whose two amounts share no set bit reverts.
    // ---------------------------------------------------------------------------------------------
    function test_A03_validCrossingLimitOrderRevertsZeroCostTrade() public {
        uint256 base = 0.025 ether;
        uint256 price = 1.5214 ether; // multiple of TICK_SIZE
        uint256 quote = base * price / 1 ether; // 0.038035 ether
        assertTrue(quote > 0 && base > 0 && (quote & base) == 0, "amounts share no bit");

        _fund(users[0], address(baseToken), base);
        _limit(users[0], Side.SELL, base, price, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);

        _fund(honest, address(quoteToken), quote);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _limit(honest, Side.BUY, base, price, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);

        // control: same trade as a fill order succeeds, so the trade itself is valid
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: base,
            priceLimit: price,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
        });
        vm.prank(honest);
        ICLOB.PostFillOrderResult memory r = clob.postFillOrder(honest, f);
        assertEq(uint256(-r.quoteTokenAmountTraded), quote);
    }

    // ---------------------------------------------------------------------------------------------
    // A-04: amend() keeping side and price only changes the amount; args.cancelTimestamp is ignored
    // (but emitted in OrderAmended). A maker who amends to add an expiry stays fillable afterwards.
    // ---------------------------------------------------------------------------------------------
    // A-04 harm in numbers (helper keeps the test below the stack limit; same single test, same calls)
    function _a04FillAfterExpiryAndMeasure(address mm, uint256 orderId, uint256 price) internal {
        // harm: the market has moved up; another ordinary maker now asks 1.2 (the next real ask)
        address market = makeAddr("marketA04");
        uint256 marketPrice = 1.2 ether;
        _fund(market, address(baseToken), 1 ether);
        _limit(market, Side.SELL, 1 ether, marketPrice, 0, ICLOB.LimitOrderType.POST_ONLY);
        _fund(honest, address(quoteToken), 1 ether);
        uint256 makerQuoteBefore = accountManager.getAccountBalance(mm, address(quoteToken));
        uint256 takerQuoteBefore = accountManager.getAccountBalance(honest, address(quoteToken));
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: 0.9 ether,
            priceLimit: price,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
        });
        vm.prank(honest);
        ICLOB.PostFillOrderResult memory fr = clob.postFillOrder(honest, f);
        assertEq(uint256(fr.baseTokenAmountTraded), 0.9 ether, "maker filled after intended expiry");

        // Amounts: the maker's 0.9 base (which should have expired and stayed the maker's) was sold at the stale 1.0
        uint256 takerPaid = takerQuoteBefore - accountManager.getAccountBalance(honest, address(quoteToken));
        assertEq(takerPaid, 0.9 ether, "taker paid 0.9 quote for 0.9 base");
        assertEq(
            accountManager.getAccountBalance(mm, address(quoteToken)) - makerQuoteBefore,
            0.9 ether - getMakerFee(mm, 0.9 ether),
            "maker got 0.9 quote less maker fee for base the market prices at 1.08"
        );
        assertEq(clob.getOrder(orderId).id.unwrap(), 0, "maker's order (and its 0.9 base) is gone");
        (, uint256 bestAsk) = clob.getTOB();
        assertEq(bestAsk, marketPrice, "next real ask is 1.2");
        uint256 marketValue = 0.9 ether * marketPrice / 1 ether; // 1.08 quote
        uint256 makerLoss = marketValue - takerPaid;
        assertEq(makerLoss, 0.18 ether, "maker loses 0.18 quote (+ maker fee) vs the market; taker gains the same");
        assertEq(makerLoss * 10_000 / marketValue, 1666, "16.66% of the 0.9-base order's market value");
    }

    function test_A04_amendSamePriceIgnoresNewCancelTimestamp() public {
        address mm = users[0];
        uint256 price = 1 ether;
        _fund(mm, address(baseToken), 2 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(mm, Side.SELL, 1 ether, price, 0, ICLOB.LimitOrderType.POST_ONLY);

        uint32 expiry = uint32(block.timestamp + 1 hours);
        ICLOB.AmendArgs memory a = ICLOB.AmendArgs({
            orderId: r.orderId,
            amountInBase: 0.9 ether,
            price: price,
            cancelTimestamp: expiry,
            side: Side.SELL,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        vm.prank(mm);
        clob.amend(mm, a);
        assertEq(clob.getOrder(r.orderId).amount, 0.9 ether);
        assertEq(clob.getOrder(r.orderId).cancelTimestamp, 0, "expiry not stored");

        vm.warp(block.timestamp + 2 hours); // past the expiry the maker asked for
        _a04FillAfterExpiryAndMeasure(mm, r.orderId, price);

        // control: the same amend with a price change does store the expiry
        ICLOB.PostLimitOrderResult memory r2 =
            _limit(mm, Side.SELL, 1 ether, price, 0, ICLOB.LimitOrderType.POST_ONLY);
        a.orderId = r2.orderId;
        a.price = price + TICK_SIZE;
        a.cancelTimestamp = uint32(block.timestamp + 1 hours);
        vm.prank(mm);
        clob.amend(mm, a);
        assertEq(clob.getOrder(r2.orderId).cancelTimestamp, a.cancelTimestamp);
    }

    // ---------------------------------------------------------------------------------------------
    // Seen-item test attempts
    // ---------------------------------------------------------------------------------------------

    // S: getNextOrders walks bids toward higher prices (getNextBiggestPrice) so it stops after the
    // best bid level instead of continuing down the book (view only).
    function test_AS_getNextOrdersBidDirection() public {
        address mm = users[0];
        _fund(mm, address(quoteToken), 10 ether);
        ICLOB.PostLimitOrderResult memory r1 =
            _limit(mm, Side.BUY, 1 ether, 1 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        _limit(mm, Side.BUY, 1 ether, 0.9 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        Order[] memory os = clob.getNextOrders(r1.orderId, 2);
        assertEq(os[0].id.unwrap(), r1.orderId);
        assertEq(os[1].id.unwrap(), 0, "second bid level not returned");
    }

    // S: getFeeAt refuses index 15 although packFeeRates accepts 16 tiers.
    function test_AS_feeIndex15Rejected() public {
        FeeHarnessA h = new FeeHarnessA();
        uint16[] memory fees = new uint16[](16);
        fees[15] = 77;
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        h.getFeeAt(fees, 15);
        assertEq(h.getFeeAt(fees, 14), 0);
    }

    // S: bid rounding leaves unaccounted quote dust in AccountManager (protocol-favourable).
    function test_AS_bidPartialFillDust() public {
        address mm = users[0];
        uint256 price = 1.5 ether;
        uint256 amt = 1 ether + 3;
        uint256 posted = amt * price / 1 ether;
        _fund(mm, address(quoteToken), posted);
        ICLOB.PostLimitOrderResult memory r = _limit(mm, Side.BUY, amt, price, 0, ICLOB.LimitOrderType.POST_ONLY);
        _fund(honest, address(baseToken), amt);
        uint256 paidOut;
        for (uint256 i; i < 3; i++) {
            ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
                amount: 1,
                priceLimit: price,
                side: Side.SELL,
                amountIsBase: true,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            });
            vm.prank(honest);
            ICLOB.PostFillOrderResult memory fr = clob.postFillOrder(honest, f);
            paidOut += uint256(fr.quoteTokenAmountTraded);
        }
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        vm.prank(mm);
        (uint256 refunded,) = clob.cancel(mm, ICLOB.CancelArgs(ids));
        assertEq(paidOut, 3, "each 1-wei fill pays 1 wei quote");
        assertLe(paidOut + refunded, posted);
        assertEq(posted - paidOut - refunded, 1, "1 wei quote stays in AccountManager, owned by nobody");
    }

    // S: the limits-per-tx counter is shared by all callers in a tx and keyed per market; exempt
    // callers still bump it, so a non-exempt caller later in the same tx is blocked.
    function test_AS_limitCounterSharedAcrossCallers() public {
        PlacerA ex = new PlacerA(clob, accountManager, baseToken);
        PlacerA nonEx = new PlacerA(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(ex), true); // documented whitelist config
        baseToken.mint(address(ex), 100 ether);
        baseToken.mint(address(nonEx), 100 ether);
        BatchA b = new BatchA();
        vm.expectRevert(bytes4(keccak256("LimitsPlacedExceedsMax()")));
        b.run(ex, 2, nonEx, 1); // max is 2: exempt placed 2, non-exempt's first is refused
    }

    // S: uint8 transient counter: after an exempt caller places 256 limits in one tx, the stored
    // value is 256 (add in assembly, no mask). Record how a non-exempt caller reads it afterwards.
    function test_AS_limitCounterUint8Wrap() public {
        PlacerA ex = new PlacerA(clob, accountManager, baseToken);
        PlacerA nonEx = new PlacerA(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(ex), true);
        baseToken.mint(address(ex), 300 ether);
        baseToken.mint(address(nonEx), 100 ether);
        BatchA b = new BatchA();
        uint256 before = clob.getNumAsks();
        // counter wraps: the non-exempt contract places 2 limits (max is 2) after 256 exempt ones
        b.run(ex, 256, nonEx, 2);
        assertEq(clob.getNumAsks(), before + 258, "non-exempt caller was not blocked");
    }
}

contract PlacerA {
    CLOB clob;
    address am;
    ERC20Harness base;

    constructor(CLOB c, AccountManager a, ERC20Harness b) {
        clob = c;
        am = address(a);
        base = b;
    }

    function place(uint256 n) external {
        base.approve(am, 0.1 ether * n);
        AccountManager(am).deposit(address(this), address(base), 0.1 ether * n);
        for (uint256 i; i < n; i++) {
            clob.postLimitOrder(
                address(this),
                ICLOB.PostLimitOrderArgs({
                    amountInBase: 0.1 ether,
                    price: 2 ether,
                    cancelTimestamp: 0,
                    side: Side.SELL,
                    clientOrderId: 0,
                    limitOrderType: ICLOB.LimitOrderType.POST_ONLY
                })
            );
        }
    }
}

contract BatchA {
    function run(PlacerA a, uint256 na, PlacerA b, uint256 nb) external {
        a.place(na);
        b.place(nb);
    }
}
