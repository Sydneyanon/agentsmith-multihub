// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {BookLib} from "contracts/clob/types/Book.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";
import {PackedFeeRatesLib, PackedFeeRates} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";
import {ILaunchpad} from "contracts/launchpad/interfaces/ILaunchpad.sol";

/// Thin external wrapper around the real PackedFeeRatesLib (pure library, no state).
contract PXFeeLibWrap {
    function pack(uint16[] memory f) external pure returns (uint256) {
        return PackedFeeRates.unwrap(PackedFeeRatesLib.packFeeRates(f));
    }

    function at(uint256 p, uint256 i) external pure returns (uint16) {
        return PackedFeeRatesLib.getFeeAt(PackedFeeRates.wrap(p), i);
    }
}

/// Minimal 1%-fee-on-transfer token (for X-S15).
contract PXFoT {
    string public name = "FOT";
    string public symbol = "FOT";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
        totalSupply += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        _move(msg.sender, to, a);
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        _move(f, to, a);
        return true;
    }

    function _move(address f, address to, uint256 a) internal {
        balanceOf[f] -= a;
        uint256 fee = a / 100;
        balanceOf[to] += a - fee;
        totalSupply -= fee;
    }
}

/// Places limit asks on one CLOB as msg.sender == itself (for X-S10).
contract PXPlacer {
    function setup(AccountManager am, ERC20Harness base, uint256 amt) external {
        base.mint(address(this), amt);
        base.approve(address(am), amt);
        am.deposit(address(this), address(base), amt);
    }

    function place(CLOB c, uint256 n, uint256 price, uint256 amt) external {
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: amt,
            price: price,
            cancelTimestamp: 0,
            side: Side.SELL,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        for (uint256 i; i < n; ++i) c.postLimitOrder(address(this), a);
    }
}

/// Runs both placers inside ONE top-level call so the transient limit counter is shared.
contract PXCoordinator {
    function run(CLOB c, PXPlacer exempt, uint256 n1, PXPlacer plain, uint256 n2) external {
        exempt.place(c, n1, 1e18, 0.005 ether);
        plain.place(c, n2, 1e18, 0.005 ether);
    }
}

contract PXSeenTest is PoCTestBase {
    address attacker = makeAddr("px-attacker");
    address victim = makeAddr("px-victim");

    function _deposit(address who, ERC20Harness tkn, uint256 amt) internal {
        tkn.mint(who, amt);
        vm.startPrank(who);
        tkn.approve(address(accountManager), amt);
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

    // ------------------------------------------------------------------ X-S01
    function test_PXS01_feeIndex15_packedButUnreadable() public {
        PXFeeLibWrap w = new PXFeeLibWrap();
        uint16[] memory f = new uint16[](16);
        for (uint256 i; i < 16; ++i) f[i] = uint16(100 + i);
        uint256 p = w.pack(f); // 16 fields accepted
        assertEq(w.at(p, 14), 114);
        assertEq(uint16(p >> 240), 115, "field 15 is stored");
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        w.at(p, 15); // but cannot be read
        // only reachable index source: FeeTiers enum (3 values) via AccountManager
        (bool ok,) = address(accountManager).call(
            abi.encodeWithSelector(AccountManager.getSpotTakerFeeRateForTier.selector, uint256(15))
        );
        assertFalse(ok, "enum decode rejects 15 before getFeeAt");
    }

    // ------------------------------------------------------------------ X-S02
    function test_PXS02_takerFeeZeroBelow2000() public {
        CLOB c = CLOB(abCLOB); // quote tokenA, base tokenB, taker tier0 = 5 bps
        _deposit(victim, tokenB, 1 ether);
        _limit(c, victim, Side.SELL, 0.5 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _deposit(attacker, tokenA, 1 ether);
        ICLOB.PostFillOrderResult memory r = _fill(c, attacker, Side.BUY, 1999, 1e18, true);
        assertEq(r.baseTokenAmountTraded, 1999);
        assertEq(r.takerFee, 0, "1999 wei trade pays 0 fee");
        r = _fill(c, attacker, Side.BUY, 2000, 1e18, true);
        assertEq(r.takerFee, 1, "2000 wei trade pays 1 wei");
        // ten 1999-wei fills: 19990 wei traded, 0 fee; one 19990 fill pays 9
        uint256 fees;
        for (uint256 i; i < 10; ++i) fees += _fill(c, attacker, Side.BUY, 1999, 1e18, true).takerFee;
        assertEq(fees, 0);
        assertEq(_fill(c, attacker, Side.BUY, 19990, 1e18, true).takerFee, 9);
    }

    // ------------------------------------------------------------------ X-S03
    function test_PXS03_hugePriceAsk_overflowsBaseBuyFill() public {
        uint256 hugePrice = (type(uint256).max / 1e16 / TICK_SIZE) * TICK_SIZE;
        setupOrder(Side.SELL, users[0], 0.1 ether, 1000 * TICK_SIZE);
        _deposit(attacker, baseToken, 1 ether);
        _limit(clob, attacker, Side.SELL, 0.1 ether, hugePrice, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(victim, quoteToken, 1 ether);
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: 0.2 ether,
            priceLimit: type(uint256).max,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        vm.prank(victim);
        vm.expectRevert(); // panic 0x11 in getQuoteTokenAmount
        clob.postFillOrder(victim, a);
        // same size, sane limit: fills the 0.1 real liquidity
        a.priceLimit = 2000 * TICK_SIZE;
        vm.prank(victim);
        ICLOB.PostFillOrderResult memory r = clob.postFillOrder(victim, a);
        assertEq(r.baseTokenAmountTraded, int256(0.1 ether));
        // quote-denominated buy with max limit also works (breaks before multiplying)
        _deposit(victim, quoteToken, 1 ether);
        setupOrder(Side.SELL, users[1], 0.1 ether, 1000 * TICK_SIZE);
        a.priceLimit = type(uint256).max;
        a.amountIsBase = false;
        a.amount = 0.02 ether;
        vm.prank(victim);
        clob.postFillOrder(victim, a);
    }

    // ------------------------------------------------------------------ X-S04
    function test_PXS04_unneededEviction_existingLevel() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        for (uint256 i; i < MAXL; ++i) setupOrder(Side.SELL, users[i % 5], 0.01 ether, (2000 + i) * TICK_SIZE);
        uint256 worst = (2000 + MAXL - 1) * TICK_SIZE;
        _deposit(attacker, baseToken, 1 ether);
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 2000 * TICK_SIZE, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(clob.getLimit(worst, Side.SELL).numOrders, 0, "worst maker evicted");
        assertEq(_countAskLevels(clob), MAXL - 1, "book below cap after a non-level-adding order");
    }

    function test_PXS04b_cannotJoinWorstLevelWhenFull() public {
        uint256 MAXL = clob.maxNumLimitsPerSide();
        for (uint256 i; i < MAXL; ++i) setupOrder(Side.SELL, users[i % 5], 0.01 ether, (2000 + i) * TICK_SIZE);
        uint256 worst = (2000 + MAXL - 1) * TICK_SIZE;
        _deposit(attacker, baseToken, 1 ether);
        vm.expectRevert(CLOB.MaxOrdersInBookPostNotCompetitive.selector);
        _limit(clob, attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, worst, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
    }

    // ------------------------------------------------------------------ X-S05
    function test_PXS05_takerBuyRoundsDown() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, 1 ether);
        uint256 price = 1999 * 1e14; // 0.1999
        _limit(c, victim, Side.SELL, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, tokenA, 1 ether);
        uint256 makerQuoteBefore = accountManager.getAccountBalance(victim, address(tokenA));
        ICLOB.PostFillOrderResult memory r = _fill(c, attacker, Side.BUY, 10, price, true);
        assertEq(r.baseTokenAmountTraded, 10);
        assertEq(r.quoteTokenAmountTraded, -1, "pays 1 wei for 1.999 wei of value");
        // harm in numbers: the ask maker sold 10 wei of base worth 10*0.1999 = 1.999 quote wei and is credited 1 wei;
        // in units of 1e-3 wei the maker is short 1999 - 1000 = 999 (0.999 quote wei, 49.97% of this fill's value)
        uint256 makerGot = accountManager.getAccountBalance(victim, address(tokenA)) - makerQuoteBefore;
        assertEq(makerGot, 1, "maker credited 1 quote wei");
        assertEq(10 * price * 1000 / 1e18 - makerGot * 1000, 999, "maker short 0.999 quote wei on this fill");
        assertEq(accountManager.getAccountBalance(attacker, address(tokenB)), 10, "taker received 10 wei base");
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        _fill(c, attacker, Side.BUY, 4, price, true);
    }

    // ------------------------------------------------------------------ X-S06
    function test_PXS06_bidPartialFills_leaveOIDust() public {
        CLOB c = CLOB(abCLOB);
        uint256 price = 1999 * 1e14;
        _deposit(victim, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, victim, Side.BUY, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, tokenB, 1 ether);
        int256 quoteToTaker;
        for (uint256 i; i < 9; ++i) quoteToTaker += _fill(c, attacker, Side.SELL, 0.001 ether + 7, 0, true).quoteTokenAmountTraded;
        Order memory o = c.getOrder(r.orderId);
        (uint256 qOI,) = c.getOpenInterest();
        uint256 owned = o.amount * price / 1e18;
        assertEq(qOI - owned, 4, "4 wei OI owned by no order");
        uint256 amBefore = tokenA.balanceOf(address(accountManager));
        vm.prank(victim);
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        c.cancel(victim, ICLOB.CancelArgs(ids));
        (qOI,) = c.getOpenInterest();
        assertEq(qOI, 4, "OI 4 on an empty bid book");
        assertEq(c.getNumBids(), 0);
        assertEq(tokenA.balanceOf(address(accountManager)), amBefore);
        // harm in numbers: the bid maker's quote spent (deposit 1e18 minus final balance) against the quote the
        // takers were paid (gross) for the same 9 fills: the maker is short 4 wei, held by the AM in no account
        uint256 makerSpent = 1 ether - accountManager.getAccountBalance(victim, address(tokenA));
        assertEq(makerSpent, 1799100000000013, "bid maker quote spent");
        assertEq(uint256(quoteToTaker), 1799100000000009, "quote paid to takers for the fills");
        assertEq(makerSpent - uint256(quoteToTaker), 4, "bid maker loses 4 quote wei (of a 1.999e15 wei order)");
    }

    // ------------------------------------------------------------------ X-S07
    function test_PXS07_amendAmountIgnoresTimestamp() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, 1 ether);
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
        // after the requested expiry the maker is still filled
        vm.warp(block.timestamp + 100);
        _deposit(attacker, tokenA, 1 ether);
        uint256 makerQuoteBefore = accountManager.getAccountBalance(victim, address(tokenA));
        ICLOB.PostFillOrderResult memory f = _fill(c, attacker, Side.BUY, 0.02 ether, 1e17, true);
        assertEq(f.baseTokenAmountTraded, int256(0.02 ether), "filled 0.02 base after requested expiry");
        // harm in numbers: the maker asked for the order to expire at t+10; at t+100 all 0.02 base of it
        // (100% of the order, 2% of the maker's 1e18 base deposit) is sold to the taker, who receives 0.02 base
        assertEq(accountManager.getAccountBalance(victim, address(tokenB)), 1 ether - 0.02 ether, "maker base: 0.98 left, 0.02 sold");
        assertEq(f.takerFee, 0.00001 ether, "5 bps taker fee in base");
        assertEq(accountManager.getAccountBalance(attacker, address(tokenB)), 0.02 ether - 0.00001 ether, "taker gained 0.01999 base (0.02 less fee) after expiry");
        assertEq(accountManager.getAccountBalance(victim, address(tokenA)) - makerQuoteBefore, uint256(0.002 ether) - 0.002 ether * 3 / 10000, "maker credited 0.0019994 quote: its own price less 3 bps maker fee");
        assertEq(c.getOrder(r.orderId).amount, 0, "nothing left to cancel");
    }

    // ------------------------------------------------------------------ X-S08
    function test_PXS08_lotSizeSetterUnreachable() public {
        (bool ok,) = address(clobManager).call(abi.encodeWithSignature("setLotSizeInBase(uint256)", 0));
        assertFalse(ok, "no manager entry point");
        (ok,) = address(clobManager).call(
            abi.encodeWithSignature("setLotSizeInBase(address[],uint256[])", new address[](0), new uint256[](0))
        );
        assertFalse(ok);
        vm.expectRevert(); // onlyManager
        clob.setLotSizeInBase(5);
        vm.prank(address(clobManager));
        vm.expectRevert(); // natspec: "0 disables"; code reverts
        clob.setLotSizeInBase(0);
    }

    // ------------------------------------------------------------------ X-S09
    function test_PXS09_adminSettersSkipZeroValueCheck() public {
        CLOB c = CLOB(abCLOB);
        ICLOB[] memory cs = new ICLOB[](1);
        cs[0] = ICLOB(abCLOB);
        uint256[] memory v = new uint256[](1);
        v[0] = 1;
        clobManager.setTickSizes(cs, v); // owner (trusted TICK_SIZE_SETTER)
        v[0] = 100;
        clobManager.setMinLimitOrderAmounts(cs, v);
        assertEq(c.getTickSize(), 1);
        assertEq(c.getQuoteTokenAmount(1, 100), 0, "min order at min tick worth 0 quote");
        // createMarket would reject the same pair of values
        SettingsParams memory s = SettingsParams(address(this), 20, 100, 1, 1);
        ERC20Harness fresh = new ERC20Harness("F", "F");
        vm.expectRevert(CLOBManager.InvalidSettings.selector);
        clobManager.createMarket(address(fresh), address(tokenA), s);
        // a user then tries the min bid at the min tick
        _deposit(attacker, tokenA, 1 ether);
        uint256 balBefore = accountManager.getAccountBalance(attacker, address(tokenA));
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: 100,
            price: 1,
            cancelTimestamp: 0,
            side: Side.BUY,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        // observed: the zero-value bid is rejected by the post-time ZeroOrder guard
        vm.prank(attacker);
        vm.expectRevert(CLOB.ZeroOrder.selector);
        c.postLimitOrder(attacker, a);
        assertEq(accountManager.getAccountBalance(attacker, address(tokenA)), balBefore);
        assertEq(c.getNumBids(), 0);
    }

    // ------------------------------------------------------------------ X-S10
    function test_PXS10_sharedCounter_tightens() public {
        CLOB c = CLOB(abCLOB); // maxLimitsPerTx 20
        PXPlacer ex = new PXPlacer();
        PXPlacer pl = new PXPlacer();
        ex.setup(accountManager, tokenB, 10 ether);
        pl.setup(accountManager, tokenB, 10 ether);
        address[] memory who = new address[](1);
        who[0] = address(ex);
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(who, t);
        PXCoordinator co = new PXCoordinator();
        // control: non-exempt alone may place 20
        co.run(c, ex, 0, pl, 20);
        // exempt places 20 first -> non-exempt in same tx cannot place even 1
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        co.run(c, ex, 20, pl, 1);
    }

    function test_PXS10_uint8Wrap_resetsSharedCounter() public {
        CLOB c = CLOB(abCLOB);
        PXPlacer ex = new PXPlacer();
        PXPlacer pl = new PXPlacer();
        ex.setup(accountManager, tokenB, 10 ether);
        pl.setup(accountManager, tokenB, 10 ether);
        address[] memory who = new address[](1);
        who[0] = address(ex);
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(who, t);
        PXCoordinator co = new PXCoordinator();
        // exempt 255 -> non-exempt blocked
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        co.run(c, ex, 255, pl, 1);
        // exempt 256 -> counter read as uint8 wraps to 0: non-exempt places 20 more in the same tx
        uint256 asksBefore = c.getNumAsks();
        co.run(c, ex, 256, pl, 20);
        assertEq(c.getNumAsks() - asksBefore, 276);
        // and the 21st still reverts
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        co.run(c, ex, 256, pl, 21);
    }

    // ------------------------------------------------------------------ X-S11
    function test_PXS11_nextBiggest_absentAboveMax_returns0() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, 1 ether);
        _limit(c, victim, Side.SELL, 0.01 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _limit(c, victim, Side.SELL, 0.01 ether, 2e18, ICLOB.LimitOrderType.POST_ONLY);
        assertEq(c.getNextBiggestPrice(2e18, Side.SELL), type(uint256).max, "max key -> MAX sentinel");
        assertEq(c.getNextBiggestPrice(5e18, Side.SELL), 0, "absent key above max -> 0");
        assertEq(c.getNextBiggestPrice(1.5e18, Side.SELL), 2e18);
        // getNextOrders still terminates (via null head of MAX limit), so no wrong output here
        (, uint256 ask) = c.getTOB();
        Order memory head = c.getOrder(c.getLimit(ask, Side.SELL).headOrder.unwrap());
        Order[] memory o = c.getNextOrders(head.id.unwrap(), 5);
        assertEq(o[1].price, 2e18);
        assertEq(o[2].id.unwrap(), 0);
    }

    // ------------------------------------------------------------------ X-S12
    function test_PXS12_getNextOrders_untruncated_and_bidsWalkUp() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, 1 ether);
        _deposit(victim, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory a1 = _limit(c, victim, Side.SELL, 0.01 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _limit(c, victim, Side.SELL, 0.01 ether, 2e18, ICLOB.LimitOrderType.POST_ONLY);
        Order[] memory o = c.getNextOrders(a1.orderId, 10);
        assertEq(o.length, 10, "untruncated");
        assertEq(o[2].id.unwrap(), 0);
        ICLOB.PostLimitOrderResult memory b1 = _limit(c, victim, Side.BUY, 0.01 ether, 5e17, ICLOB.LimitOrderType.POST_ONLY);
        ICLOB.PostLimitOrderResult memory b2 = _limit(c, victim, Side.BUY, 0.01 ether, 2e17, ICLOB.LimitOrderType.POST_ONLY);
        o = c.getNextOrders(b2.orderId, 3);
        assertEq(o[1].id.unwrap(), b1.orderId, "from worse bid 0.2 walks UP to better bid 0.5");
        (Order[] memory pg,) = c.getOrdersPaginated(5e17, Side.BUY, 3);
        assertEq(pg.length, 2);
        assertEq(pg[1].id.unwrap(), b2.orderId, "paginated walks down");
    }

    // ------------------------------------------------------------------ X-S13
    function test_PXS13_createMarket_lotAboveMin() public {
        SettingsParams memory s = SettingsParams(address(this), 20, 0.005 ether, 0.0001 ether, 1 ether);
        ERC20Harness fb = new ERC20Harness("FB", "FB");
        address m = clobManager.createMarket(address(fb), address(tokenA), s); // owner = trusted creator
        CLOB c = CLOB(m);
        assertEq(c.getLotSizeInBase(), 1 ether);
        _deposit(attacker, fb, 10 ether);
        vm.expectRevert(BookLib.LotSizeInvalid.selector);
        _limit(c, attacker, Side.SELL, 0.005 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY); // min size unusable
        _limit(c, attacker, Side.SELL, 1 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY); // effective min = 1 ether
    }

    // ------------------------------------------------------------------ X-S14
    function test_PXS14_amendBidTinyChange_ZeroOrder() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory r = _limit(c, victim, Side.BUY, 0.01 ether, 1e14, ICLOB.LimitOrderType.POST_ONLY);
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
        a.amountInBase = 0.01 ether + 1e4; // worth 1 quote wei more: works
        vm.prank(victim);
        c.amend(victim, a);
        assertEq(c.getOrder(r.orderId).amount, 0.01 ether + 1e4);
    }

    // ------------------------------------------------------------------ X-S15
    function test_PXS15_feeOnTransfer_overCredits() public {
        PXFoT f = new PXFoT();
        address honest = makeAddr("px-honest");
        f.mint(honest, 100 ether);
        f.mint(attacker, 100 ether);
        vm.prank(honest);
        f.approve(address(accountManager), 100 ether);
        vm.prank(honest);
        accountManager.deposit(honest, address(f), 100 ether);
        vm.prank(attacker);
        f.approve(address(accountManager), 100 ether);
        vm.prank(attacker);
        accountManager.deposit(attacker, address(f), 100 ether);
        assertEq(accountManager.getAccountBalance(attacker, address(f)), 100 ether, "credited 100");
        assertEq(f.balanceOf(address(accountManager)), 198 ether, "AM received 198 for 200 credited");
        vm.prank(attacker);
        accountManager.withdraw(attacker, address(f), 100 ether);
        // honest cannot withdraw his 100 credit: AM only has 98
        vm.prank(honest);
        vm.expectRevert();
        accountManager.withdraw(honest, address(f), 100 ether);
        assertEq(f.balanceOf(address(accountManager)), 98 ether);
        // harm in numbers: attacker delivered 99 (100 less 1% fee) but was credited and paid out 100, i.e. 1 ether
        // more than he brought; the honest depositor's 100 credit is backed by only 98: short 2 ether (2% of deposit)
        uint256 attackerDelivered = 100 ether - 100 ether / 100;
        assertEq(accountManager.getAccountBalance(attacker, address(f)), 0, "attacker credit fully withdrawn");
        assertEq(100 ether - attackerDelivered, 1 ether, "attacker withdrew 1 ether more than he delivered");
        uint256 honestCredit = accountManager.getAccountBalance(honest, address(f));
        assertEq(honestCredit, 100 ether, "honest still credited 100");
        vm.prank(honest);
        accountManager.withdraw(honest, address(f), 98 ether); // all the AM holds
        assertEq(accountManager.getAccountBalance(honest, address(f)), 2 ether, "2 ether of credit left");
        assertEq(f.balanceOf(address(accountManager)), 0, "AM empty");
        vm.prank(honest);
        vm.expectRevert();
        accountManager.withdraw(honest, address(f), 1); // not even 1 wei more can come out
        assertEq(honestCredit - 98 ether, 2 ether, "honest loses 2 ether of his 100 ether deposit (2%)");
    }

    // ------------------------------------------------------------------ X-S16
    function test_PXS16_launchpadWrappers_forwardMsgSenderOnly() public {
        address lt = launchpad.launch("x", "x", "");
        ILaunchpad.BuyData memory bd = ILaunchpad.BuyData({
            account: attacker,
            token: lt,
            recipient: attacker,
            amountOutBase: 1 ether,
            maxAmountInQuote: type(uint256).max
        });
        vm.expectCall(address(launchpad), abi.encodeCall(ILaunchpad.buy, (bd)));
        vm.prank(attacker);
        router.launchpadBuy(lt, 1 ether, address(USDC), type(uint256).max);
        vm.expectCall(
            address(launchpad), abi.encodeCall(ILaunchpad.sell, (attacker, lt, attacker, 1 ether, 0))
        );
        vm.prank(attacker);
        router.launchpadSell(lt, 1 ether, 0);
    }
}
