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
import {FeeTiers} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";

/// Plain ERC20 with configurable decimals (plain ERC20 mock, as the existing tests use ERC20Harness).
contract RXDecToken is ERC20Harness {
    uint8 internal d;

    constructor(uint8 _d) ERC20Harness("DEC", "DEC") {
        d = _d;
    }

    function decimals() public view override returns (uint8) {
        return d;
    }
}

/// An ordinary (non-exempt) user contract: deposits, fills and posts as itself in ONE top-level call.
contract RXActor {
    function deposit(AccountManager am, ERC20Harness t, uint256 amt) external {
        t.mint(address(this), amt);
        t.approve(address(am), amt);
        am.deposit(address(this), address(t), amt);
    }

    function approveRouter(AccountManager am, address router, uint256 roles) external {
        am.approveOperator(router, roles);
    }

    /// n IOC fills in one transaction; returns gas used by the loop and summed results
    function fills(CLOB c, Side side, uint256 amt, uint256 priceLimit, uint256 n)
        external
        returns (uint256 gasUsed, int256 sumQuote, int256 sumBase, uint256 sumFee)
    {
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: amt,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        uint256 g = gasleft();
        for (uint256 i; i < n; ++i) {
            ICLOB.PostFillOrderResult memory r = c.postFillOrder(address(this), a);
            sumQuote += r.quoteTokenAmountTraded;
            sumBase += r.baseTokenAmountTraded;
            sumFee += r.takerFee;
        }
        gasUsed = g - gasleft();
    }

    function _args(uint256 price) internal pure returns (ICLOB.PostLimitOrderArgs memory) {
        return ICLOB.PostLimitOrderArgs({
            amountInBase: 0.005 ether,
            price: price,
            cancelTimestamp: 0,
            side: Side.SELL,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
    }

    /// nDirect asks straight to the CLOB, then nRouter asks through the GTERouter, all in one tx
    function placeMixed(CLOB c, GTERouter router, uint256 nDirect, uint256 nRouter) external {
        for (uint256 i; i < nDirect; ++i) c.postLimitOrder(address(this), _args(1e18 + i * 1e14));
        for (uint256 i; i < nRouter; ++i) router.clobPostLimitOrder(ICLOB(address(c)), _args(2e18 + i * 1e14));
    }
}

contract RX1StrengthenTest is PoCTestBase {
    address attacker = makeAddr("rx-attacker");
    address victim = makeAddr("rx-victim");
    address other = makeAddr("rx-other");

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

    function _clobHop(address tokenOut) internal pure returns (bytes memory) {
        return abi.encodePacked(
            uint8(GTERouter.HopType.CLOB_FILL),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: tokenOut}))
        );
    }

    // ------------------------------------------------------------------ X-S01
    /// Every in-scope route into getFeeAt passes uint256(FeeTiers) (0..2). Tier 15 cannot be stored or passed.
    function test_RX1_S01_feeIndex15_unreachableThroughAMandCLOB() public {
        address[] memory who = new address[](1);
        who[0] = attacker;
        // even the trusted FEE_TIER_SETTER cannot store tier 3 or 15: ABI enum validation rejects it
        uint256[] memory raw = new uint256[](1);
        for (uint256 t = 3; t <= 15; t += 12) {
            raw[0] = t;
            (bool ok,) = address(clobManager).call(
                abi.encodeWithSelector(CLOBManager.setAccountFeeTiers.selector, who, raw)
            );
            assertFalse(ok, "tier >= 3 rejected before reaching storage");
        }
        // view getters: same enum decode
        (bool ok2,) = address(accountManager).call(
            abi.encodeWithSelector(AccountManager.getSpotMakerFeeRateForTier.selector, uint256(15))
        );
        assertFalse(ok2);
        // the max reachable index (TWO) works on a real fill: no revert, no mischarge path to index 15
        FeeTiers[] memory ft = new FeeTiers[](1);
        ft[0] = FeeTiers.TWO;
        clobManager.setAccountFeeTiers(who, ft);
        assertEq(uint8(accountManager.getFeeTier(attacker)), 2);
        _deposit(victim, tokenB, 1 ether);
        _limit(CLOB(abCLOB), victim, Side.SELL, 0.5 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _deposit(attacker, tokenA, 1 ether);
        ICLOB.PostFillOrderResult memory r = _fill(CLOB(abCLOB), attacker, Side.BUY, 0.1 ether, 1e18, true);
        assertEq(r.baseTokenAmountTraded, int256(0.1 ether), "tier-2 fill settles normally");
    }

    // ------------------------------------------------------------------ X-S02
    /// Fee avoided by splitting is bounded by < 1 base atom per fill, even on a 0-decimal base token.
    function test_RX1_S02_splitFeeAvoidance_boundedBelowOneAtomPerFill() public {
        RXDecToken b0 = new RXDecToken(0); // base, 0 decimals (1 atom = 1 whole token)
        SettingsParams memory s = SettingsParams(address(this), 20, 100, 1e14, 1);
        CLOB c = CLOB(clobManager.createMarket(address(b0), address(tokenA), s));
        assertEq(c.getMarketConfig().baseSize, 1);
        _deposit(victim, ERC20Harness(address(b0)), 1_000_000);
        _limit(c, victim, Side.SELL, 1_000_000, 1e18, ICLOB.LimitOrderType.POST_ONLY); // 1 quote token per unit
        _deposit(attacker, tokenA, 1_000_000 ether);
        // one 19990-unit fill: fee 9 units (exact fee 9.995)
        assertEq(_fill(c, attacker, Side.BUY, 19_990, 1e18, true).takerFee, 9);
        // ten 1999-unit fills: fee 0 each (exact fee 0.9995 each)
        uint256 fees;
        for (uint256 i; i < 10; ++i) fees += _fill(c, attacker, Side.BUY, 1999, 1e18, true).takerFee;
        assertEq(fees, 0);
        // the saving per split fill is the floor remainder: always < 1 atom (here 0.9995 = the whole 5 bps fee)
        // largest-remainder fill size for 5 bps: 3999 units pays 1 (exact 1.9995) -> saving 0.9995 again
        assertEq(_fill(c, attacker, Side.BUY, 3999, 1e18, true).takerFee, 1);
        // saving in 1e-4 atoms over the 10 split fills vs the single fill: 99950 - 90000 = 9950 (< 10 atoms for 10 fills)
        assertEq(uint256(19_990) * 5000 * 1e4 / 1e7 - 9 * 1e4, uint256(9950));
    }

    // ------------------------------------------------------------------ X-S03
    /// The huge-price ask does not block the router path nor any taker that sets a sane price limit.
    function test_RX1_S03_hugeAsk_doesNotBlockRouterOrSaneLimit() public {
        uint256 hugePrice = (type(uint256).max / 1e16 / TICK_SIZE) * TICK_SIZE;
        setupOrder(Side.SELL, users[0], 0.1 ether, 1000 * TICK_SIZE); // real liquidity: 0.1 base at 0.1
        _deposit(attacker, baseToken, 1 ether);
        _limit(clob, attacker, Side.SELL, 0.1 ether, hugePrice, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);

        _deposit(victim, quoteToken, 1 ether);
        vm.prank(victim);
        accountManager.approveOperator(address(router), 1 << uint8(OperatorRoles.CLOB_FILL));
        bytes[] memory hops = new bytes[](1);
        hops[0] = _clobHop(address(baseToken));
        // router: priceLimit = max, but quote-denominated -> baseDelta at huge price is 0 -> loop breaks, no overflow
        vm.prank(victim);
        (uint256 out,) = router.executeRoute(address(quoteToken), 0.005 ether, 0, block.timestamp + 1, hops);
        assertEq(out, 0.05 ether - 0.05 ether * 5 / 10_000, "router buys 0.05 base (less 5 bps fee) past nothing");
        // router asking for more than the real liquidity: FOK revert, not an overflow panic
        vm.prank(victim);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(quoteToken), 0.01 ether, 0, block.timestamp + 1, hops);
        // base-denominated IOC with a sane limit (2x best ask): fills the remaining 0.05
        ICLOB.PostFillOrderResult memory r = _fill(clob, victim, Side.BUY, 0.2 ether, 2000 * TICK_SIZE, true);
        assertEq(r.baseTokenAmountTraded, int256(0.05 ether));
        // limit BUY (GTC) at a sane price also unaffected
        setupOrder(Side.SELL, users[1], 0.1 ether, 1000 * TICK_SIZE);
        ICLOB.PostLimitOrderResult memory lr =
            _limit(clob, victim, Side.BUY, 0.2 ether, 2000 * TICK_SIZE, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        assertEq(lr.baseTokenAmountTraded, int256(0.1 ether));
    }

    // ------------------------------------------------------------------ X-S05
    /// 2-decimal quote, base priced at $3000: taker BUY gains < 1 quote atom (~$0.01) per fill; 100 fills in one tx.
    function test_RX1_S05_takerBuyRounding_2decQuote_100fillsOneTx() public {
        RXDecToken q2 = new RXDecToken(2); // quote atom = $0.01
        SettingsParams memory s = SettingsParams(address(this), 20, 0.001 ether, 1000, 1);
        CLOB c = CLOB(clobManager.createMarket(address(tokenB), address(q2), s));
        uint256 price = 300_000; // 1 base (1e18 atoms) = 300000 quote atoms = $3000
        _deposit(victim, tokenB, 1 ether);
        _limit(c, victim, Side.SELL, 1 ether, price, ICLOB.LimitOrderType.POST_ONLY);
        RXActor taker = new RXActor();
        taker.deposit(accountManager, ERC20Harness(address(q2)), 1000);
        uint256 b = 6_666_633_333_333; // b * price / 1e18 = 1.99999 quote atoms -> pays 1
        uint256 makerQuoteBefore = accountManager.getAccountBalance(victim, address(q2));
        (uint256 gasUsed, int256 sumQuote, int256 sumBase,) = taker.fills(c, Side.BUY, b, price, 100);
        assertEq(sumQuote, -100, "taker paid 100 quote atoms ($1.00)");
        assertEq(uint256(sumBase), 100 * b, "taker received 6.67e14 base (worth 199.999 quote atoms = $1.99999)");
        uint256 makerGot = accountManager.getAccountBalance(victim, address(q2)) - makerQuoteBefore;
        assertEq(makerGot, 100, "maker credited 100 quote atoms (maker fee floors to 0)");
        // maker short, in 1e-5 atoms: 100 * 199999 - 100 * 100000 = 9999899 -> 99.99899 atoms (~$0.99999)
        assertEq(100 * b * price * 1e5 / 1e18 - makerGot * 1e5, 9_999_899);
        emit log_named_uint("gas used by 100 fills in one tx", gasUsed);
        emit log_named_uint("gas per fill", gasUsed / 100);
        assertGt(gasUsed / 100, 20_000, "each fill costs well over 20k gas for a < 1 quote atom gain");
    }

    // ------------------------------------------------------------------ X-S06
    /// Unowned quote OI grows by at most 1 quote atom per partial fill; 200 partial fills in one tx -> 200 wei.
    /// It never underflows: later cancel / post / fill / cancel all succeed.
    function test_RX1_S06_OIResidue_growthPerTx_andNoRevert() public {
        CLOB c = CLOB(abCLOB);
        uint256 price = 1999 * 1e14;
        _deposit(victim, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory r =
            _limit(c, victim, Side.BUY, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        RXActor taker = new RXActor();
        uint256 b = 10_005; // b * 0.1999 = 1999.9995 -> taker paid 1999
        taker.deposit(accountManager, tokenB, 200 * b);
        (uint256 gasUsed, int256 sumQuote,,) = taker.fills(c, Side.SELL, b, 0, 200);
        assertEq(uint256(sumQuote), 200 * 1999);
        Order memory o = c.getOrder(r.orderId);
        (uint256 qOI,) = c.getOpenInterest();
        uint256 residue = qOI - o.amount * price / 1e18;
        emit log_named_uint("unowned quote OI after 200 partial fills in one tx (wei)", residue);
        emit log_named_uint("gas used", gasUsed);
        assertEq(residue, 200, "residue grows 1 quote wei per partial fill");
        // no later call is blocked: cancel, then another user posts/fills/cancels on the bid side
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        vm.prank(victim);
        c.cancel(victim, ICLOB.CancelArgs(ids));
        (qOI,) = c.getOpenInterest();
        assertEq(qOI, 200, "OI 200 wei on an empty bid book");
        uint256 makerSpent = 1 ether - accountManager.getAccountBalance(victim, address(tokenA));
        assertEq(makerSpent - 200 * 1999, 200, "bid maker short 200 quote wei (2e-16 tokens)");
        _s06LaterCallsWork(c, price);
    }

    function _s06LaterCallsWork(CLOB c, uint256 price) internal {
        _deposit(other, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory r2 =
            _limit(c, other, Side.BUY, 0.01 ether, price, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _deposit(attacker, tokenB, 1 ether);
        _fill(c, attacker, Side.SELL, 0.005 ether, 0, true);
        uint256[] memory ids = new uint256[](1);
        ids[0] = r2.orderId;
        vm.prank(other);
        c.cancel(other, ICLOB.CancelArgs(ids));
        assertEq(accountManager.getAccountBalance(other, address(tokenA)), 1 ether - 0.005 ether * price / 1e18);
    }

    // ------------------------------------------------------------------ X-S10
    /// A non-exempt caller alone (direct, via the GTERouter, or both mixed) never exceeds maxLimitsPerTx (20).
    function test_RX1_S10_nonExemptAlone_cappedAt20_directRouterMixed() public {
        CLOB c = CLOB(abCLOB);
        RXActor a = new RXActor();
        a.deposit(accountManager, tokenB, 10 ether);
        a.approveRouter(accountManager, address(router), 1 << uint8(OperatorRoles.CLOB_LIMIT));
        GTERouter rt = router;
        assertFalse(clobManager.getMaxLimitExempt(address(a)));
        assertFalse(clobManager.getMaxLimitExempt(address(rt)));
        uint256 n0 = c.getNumAsks();
        a.placeMixed(c, rt, 20, 0); // direct: 20 ok
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        a.placeMixed(c, rt, 21, 0);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        a.placeMixed(c, rt, 0, 21); // via router: same cap
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        a.placeMixed(c, rt, 10, 11); // mixed: shared counter, same cap
        assertEq(c.getNumAsks() - n0, 20);
    }

    // ------------------------------------------------------------------ X-S14
    /// An expiry-only amend (same price, same amount, new cancelTimestamp) is denied (ZeroOrder) on both sides;
    /// the only workarounds (cancel+repost, or a price-change amend) lose time priority.
    function test_RX1_S14_expiryOnlyAmend_denied_workaroundLosesPriority() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenA, 1 ether);
        _deposit(victim, tokenB, 1 ether);
        _deposit(other, tokenA, 1 ether);
        ICLOB.PostLimitOrderResult memory vb =
            _limit(c, victim, Side.BUY, 0.01 ether, 1e17, ICLOB.LimitOrderType.POST_ONLY);
        ICLOB.PostLimitOrderResult memory va =
            _limit(c, victim, Side.SELL, 0.01 ether, 2e17, ICLOB.LimitOrderType.POST_ONLY);
        ICLOB.PostLimitOrderResult memory ob =
            _limit(c, other, Side.BUY, 0.01 ether, 1e17, ICLOB.LimitOrderType.POST_ONLY); // behind victim
        uint32 exp = uint32(block.timestamp + 1 days);
        ICLOB.AmendArgs memory a = ICLOB.AmendArgs({
            orderId: vb.orderId,
            amountInBase: 0.01 ether,
            price: 1e17,
            cancelTimestamp: exp,
            side: Side.BUY,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        vm.prank(victim);
        vm.expectRevert(CLOB.ZeroOrder.selector);
        c.amend(victim, a);
        a.orderId = va.orderId;
        a.price = 2e17;
        a.side = Side.SELL;
        vm.prank(victim);
        vm.expectRevert(CLOB.ZeroOrder.selector);
        c.amend(victim, a);
        // workaround: cancel + repost with expiry -> victim now behind `other` at 0.1
        uint256[] memory ids = new uint256[](1);
        ids[0] = vb.orderId;
        vm.prank(victim);
        c.cancel(victim, ICLOB.CancelArgs(ids));
        ICLOB.PostLimitOrderArgs memory pa = ICLOB.PostLimitOrderArgs({
            amountInBase: 0.01 ether,
            price: 1e17,
            cancelTimestamp: exp,
            side: Side.BUY,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        vm.prank(victim);
        ICLOB.PostLimitOrderResult memory vb2 = c.postLimitOrder(victim, pa);
        // a taker sells 0.01 base at 0.1: before the workaround it would fill victim (head); now it fills `other`
        _deposit(attacker, tokenB, 1 ether);
        _fill(c, attacker, Side.SELL, 0.01 ether, 1e17, true);
        assertEq(c.getOrder(ob.orderId).amount, 0, "other (originally second in queue) filled");
        assertEq(c.getOrder(vb2.orderId).amount, 0.01 ether, "victim (originally first) gets 0 of the 0.01 fill");
        assertEq(c.getOrder(vb2.orderId).cancelTimestamp, exp);
    }

    // ------------------------------------------------------------------ X-S08
    /// With a lot size > 1 (which cannot later be changed: no CLOBManager setter), a router route whose
    /// intermediate amount is not a lot multiple reverts FOKOrderNotFilled; same route into a lot-1 market works.
    function test_RX1_S08_fixedLot_breaksRouterFOKRoute() public {
        ERC20Harness tokenE = new ERC20Harness("E", "E");
        SettingsParams memory s = SettingsParams(address(this), 20, 0.01 ether, 1e14, 0.01 ether);
        CLOB eb = CLOB(clobManager.createMarket(address(tokenB), address(tokenE), s)); // base B, quote E, lot 0.01
        // liquidity: B asks on abCLOB (quote A), B bids on eb (lot 0.01) and dbCLOB (quote D, lot 1)
        _deposit(other, tokenB, 2 ether);
        _limit(CLOB(abCLOB), other, Side.SELL, 2 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _deposit(other, tokenE, 2 ether);
        _limit(eb, other, Side.BUY, 2 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _deposit(other, tokenD, 2 ether);
        _limit(CLOB(dbCLOB), other, Side.BUY, 2 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);

        _deposit(victim, tokenA, 2 ether);
        vm.prank(victim);
        accountManager.approveOperator(address(router), 1 << uint8(OperatorRoles.CLOB_FILL));
        bytes[] memory hops = new bytes[](2);
        hops[0] = _clobHop(address(tokenB)); // A -> B: out 1 B less 5 bps = 0.9995 B (not a 0.01 multiple)
        hops[1] = _clobHop(address(tokenE)); // B -> E on the lot-0.01 market
        vm.prank(victim);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        router.executeRoute(address(tokenA), 1 ether, 0, block.timestamp + 1, hops);
        // the same route ending in the lot-1 market succeeds
        hops[1] = _clobHop(address(tokenD));
        vm.prank(victim);
        (uint256 out,) = router.executeRoute(address(tokenA), 1 ether, 0, block.timestamp + 1, hops);
        assertEq(out, 0.9995 ether - 0.9995 ether * 5 / 10_000);
        // and the lot cannot be lowered: no manager entry point, the CLOB setter is onlyManager
        (bool ok,) = address(clobManager).call(abi.encodeWithSignature("setLotSizeInBase(address,uint256)", address(eb), 1));
        assertFalse(ok);
        vm.expectRevert(CLOB.ManagerUnauthorized.selector);
        eb.setLotSizeInBase(1);
        assertEq(eb.getLotSizeInBase(), 0.01 ether);
    }

    // ------------------------------------------------------------------ X-S11
    /// State-changing paths never consume getNextBiggest: posting at an absent key above the max, a sweeping
    /// fill and a cancel all behave correctly while the view returns 0 for that key.
    function test_RX1_S11_stateChangingPaths_unaffectedByZeroReturn() public {
        CLOB c = CLOB(abCLOB);
        _deposit(victim, tokenB, 1 ether);
        _limit(c, victim, Side.SELL, 0.01 ether, 1e18, ICLOB.LimitOrderType.POST_ONLY);
        _limit(c, victim, Side.SELL, 0.01 ether, 2e18, ICLOB.LimitOrderType.POST_ONLY);
        assertEq(c.getNextBiggestPrice(5e18, Side.SELL), 0);
        ICLOB.PostLimitOrderResult memory r = _limit(c, victim, Side.SELL, 0.01 ether, 5e18, ICLOB.LimitOrderType.POST_ONLY);
        assertEq(c.getNextBiggestPrice(2e18, Side.SELL), 5e18);
        _deposit(attacker, tokenA, 1 ether);
        ICLOB.PostFillOrderResult memory f = _fill(c, attacker, Side.BUY, 0.02 ether, 3e18, true);
        assertEq(f.baseTokenAmountTraded, int256(0.02 ether));
        assertEq(f.quoteTokenAmountTraded, -int256(0.01 ether + 0.02 ether), "filled 1e18 then 2e18 levels in order");
        uint256[] memory ids = new uint256[](1);
        ids[0] = r.orderId;
        vm.prank(victim);
        c.cancel(victim, ICLOB.CancelArgs(ids));
        assertEq(c.getNumAsks(), 0);
        assertEq(accountManager.getAccountBalance(victim, address(tokenB)), 1 ether - 0.02 ether);
    }
}
