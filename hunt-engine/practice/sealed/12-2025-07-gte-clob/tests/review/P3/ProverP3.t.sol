// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Prover P3 (batch 3). Real protocol contracts from the contest PoC base (PoCTestBase -> CLOBTestBase):
// AccountManager, CLOBManager, CLOB (beacon proxy). Only ERC20 tokens are harnesses. No vm.store on protocol
// state. Admin calls only where the test name/comment says so (routine documented setters: FEE_TIER_SETTER).
//
// D-S01..D-S06 and the notes-d.md:13 item (D-D01) are faithful replays of reviewer D's tests
// (test/review/D/ReviewD.t.sol). B-S13/B-S14/A-D02/B-D01/B-D02/D-D03 are new tests for this batch.

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {Limit, BookLib} from "contracts/clob/types/Book.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {FeeTiers, PackedFeeRates, PackedFeeRatesLib} from "contracts/clob/types/FeeData.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";

contract TokDecP3 is ERC20 {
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

/// Exposes the packed-fee-rate library so the "tier above packed rates -> 0" behaviour can be read directly.
contract FeeHarnessP3 {
    function pack(uint16[] memory fees) external pure returns (PackedFeeRates) {
        return PackedFeeRatesLib.packFeeRates(fees);
    }

    function at(PackedFeeRates p, uint256 i) external pure returns (uint16) {
        return PackedFeeRatesLib.getFeeAt(p, i);
    }
}

/// Minimal fee-on-transfer token (1% burnt on transferFrom): deposit credits before the transfer, so AM is
/// left short (D-D03).
contract FoTTokenP3 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        uint256 fee = a / 100; // 1%
        balanceOf[to] += a - fee;
        return true;
    }
}

/// A single taker contract that owns its account and sends many small fills in one call (D-S06).
contract SlicerP3 {
    function run(CLOB clob, uint256 slice, uint256 priceLimit, uint256 n) external {
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: slice,
            priceLimit: priceLimit,
            side: Side.SELL,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        for (uint256 i; i < n; i++) {
            clob.postFillOrder(address(this), f);
        }
    }
}

/// Places exactly one limit order (SELL) from its own, non-exempt, account. Used to build a single-tx
/// orchestration that spreads placements over many caller contracts (B-D01).
contract PlacerP3 {
    function place(CLOB c, uint256 amount, uint256 price) external {
        c.postLimitOrder(
            address(this),
            ICLOB.PostLimitOrderArgs({
                amountInBase: amount,
                price: price,
                cancelTimestamp: 0,
                side: Side.SELL,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        );
    }

    function depositAll(AccountManager am, address token) external {
        uint256 bal = ERC20(token).balanceOf(address(this));
        ERC20(token).approve(address(am), bal);
        am.deposit(address(this), token, bal);
    }
}

/// Orchestrator: in ONE top-level call it drives several child placers so all their placements fall in the
/// same transaction (transient limits-placed counter must span them) — B-D01.
contract OrchestratorP3 {
    function spread(CLOB c, PlacerP3[] memory placers, uint256 amount, uint256 startPrice, uint256 tick) external {
        for (uint256 i; i < placers.length; i++) {
            placers[i].place(c, amount, startPrice + i * tick);
        }
    }
}

contract ProverP3 is PoCTestBase {
    address attacker = makeAddr("attackerP3");
    address honest = makeAddr("honestP3");
    address victim = makeAddr("victimP3");
    address rescuer = makeAddr("rescuerP3");

    uint256 constant MIN = 0.005 ether; // MIN_LIMIT_ORDER_AMOUNT_IN_BASE of the contest base
    uint256 constant TICK = 0.0001 ether;

    ICLOB.LimitOrderType constant GTC = ICLOB.LimitOrderType.GOOD_TILL_CANCELLED;
    ICLOB.LimitOrderType constant PO = ICLOB.LimitOrderType.POST_ONLY;

    // ------------------------------------------------------------------ helpers

    function _fund(address user, address token, uint256 amount) internal {
        TokDecP3(token).mint(user, amount);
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

    // ============================================================= REPLAYS (reviewer D) =============

    // D-S01 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS01_expiredOrderBlocksPostOnlyAndAmend() public {
        address base = address(baseToken);
        _fund(victim, address(quoteToken), 100 ether);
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

        (ok, sel) = _tryFill(victim, Side.BUY, 1 ether, 0.95 ether, true);
        assertFalse(ok);
        assertEq(sel, CLOB.ZeroCostTrade.selector);
        assertEq(clob.getNumAsks(), 1, "expired ask still on the book");

        (ok,) = _tryLimit(victim, Side.BUY, 1 ether, 0.91 ether, GTC);
        assertTrue(ok, "GTC bid cleans the expired ask");
        assertEq(clob.getNumAsks(), 0);
        assertEq(_bal(attacker, base), MIN, "attacker fully refunded: the block cost gas only");
    }

    // D-S02 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS02_limitRoleOperatorCanTake() public {
        address base = address(baseToken);
        address op = makeAddr("opP3");
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        _fund(victim, address(quoteToken), 10 ether);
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
        uint256 vq0 = _bal(victim, address(quoteToken));
        uint256 vb0 = _bal(victim, base);
        vm.prank(op);
        ICLOB.PostLimitOrderResult memory r = clob.postLimitOrder(victim, a);
        assertEq(r.baseTokenAmountTraded, int256(1 ether), "limit-only operator executed a full taker trade");
        assertEq(r.amountPostedInBase, 0);
        // harm (step 5a): the victim never granted CLOB_FILL, yet 0.9 ether of their quote (9% of their 10 ether
        // deposit) was spent in an immediate taker trade, and they paid the taker fee on it.
        uint256 takerFee = getTakerFee(victim, 1 ether);
        assertEq(vq0 - _bal(victim, address(quoteToken)), 0.9 ether, "victim's quote spent by a limit-only operator");
        assertEq(_bal(victim, base) - vb0, 1 ether - takerFee, "victim received 1 base minus the taker fee");
        assertEq(r.takerFee, takerFee, "taker fee charged to the victim for a fill they never authorised");
        assertEq(takerFee, 0.0005 ether, "taker fee = 5 bps of 1 ether base");
    }

    // D-S03 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS03_dustPlaceholderAmendedUpKeepsPriority() public {
        address base = address(baseToken);
        _fund(attacker, base, 5 ether + MIN);
        _fund(attacker, address(quoteToken), 1 ether);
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

        _fund(victim, address(quoteToken), 10 ether);
        uint256 honestQ = _bal(honest, address(quoteToken));
        uint256 atkQ = _bal(attacker, address(quoteToken));
        _fill(victim, Side.BUY, 5 ether, 0.95 ether, true);
        assertEq(_bal(honest, address(quoteToken)), honestQ, "honest maker (resting for a day) got nothing");
        assertGt(_bal(attacker, address(quoteToken)) - atkQ, 4.74 ether, "attacker's just-enlarged order took the whole fill");
        // harm (step 5a): the whole 4.75 ether quote fill (5 base at 0.95) goes to the attacker's order that was
        // 1 wei until a moment ago; the honest maker, queued for a day with 5 base, gets 0 of it (100% diverted).
        uint256 fillQ = 4.75 ether;
        assertEq(_bal(attacker, address(quoteToken)) - atkQ, fillQ - getMakerFee(attacker, fillQ), "attacker took the full 4.75 quote fill");
        assertEq(_bal(honest, address(quoteToken)) - honestQ, 0, "honest maker's share of the fill: 0 of 4.75 ether");
    }

    // D-S04 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS04_tickChangeBlocksSamePriceAmend() public {
        _fund(victim, address(quoteToken), 100 ether);
        uint256 id = _limit(victim, Side.BUY, 1 ether, 0.9001 ether, 0, GTC).orderId;

        ICLOB[] memory clobs = new ICLOB[](1);
        clobs[0] = ICLOB(address(clob));
        uint256[] memory ticks = new uint256[](1);
        ticks[0] = 0.001 ether;
        clobManager.setTickSizes(clobs, ticks); // test contract is the CLOBManager owner (TICK_SIZE_SETTER)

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
        assertEq(_bal(victim, address(quoteToken)), 100 ether, "cancel still returns everything");
    }

    // D-S05 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS05_extremeAskPanicsMarketBuy() public {
        address base = address(baseToken);
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        _fund(attacker, base, MIN);
        uint256 extreme = (type(uint256).max / TICK) * TICK; // tick aligned, ~2^256
        _limit(attacker, Side.SELL, MIN, extreme, 0, PO);

        _fund(victim, address(quoteToken), 100 ether);
        (bool ok, bytes4 sel) = _tryFill(victim, Side.BUY, 2 ether, type(uint256).max, true);
        assertFalse(ok, "whole IOC buy reverts");
        assertEq(sel, bytes4(keccak256("Panic(uint256)")), "arithmetic overflow in getQuoteTokenAmount");
        ICLOB.PostFillOrderResult memory r = _fill(victim, Side.BUY, 2 ether, 1 ether, true);
        assertEq(r.baseTokenAmountTraded, int256(1 ether));
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC);
        r = _fill(victim, Side.BUY, 5 ether, type(uint256).max, false);
        assertEq(r.baseTokenAmountTraded, int256(1 ether), "quote mode: base(Q) at the extreme price is 0, loop breaks");
    }

    // D-S06 (replay) ---------------------------------------------------------------------------------
    function test_P3_DS06_feeFreeSlicesOnLowDecimalQuote() public {
        TokDecP3 q2 = new TokDecP3("GUSD2P3", 2);
        TokDecP3 b18 = new TokDecP3("BASE18P3", 18);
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
        uint256 vq0 = _bal(victim, address(q2));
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
        // harm (step 5a): same 1990-token volume (199000 quote atoms); the sliced seller keeps the 99 atoms
        // (0.99 quote token, 100% of the 5 bps taker fee) that the single order paid.
        uint256 owed = getTakerFee(victim, 199000);
        assertEq(owed, 99, "taker fee owed on 199000 quote atoms");
        uint256 got = _bal(victim, address(q2)) - vq0;
        assertEq(got, (199000 - 99) + 199000, "single order nets 198901; 100 slices net the full 199000");
        assertEq(owed - fees, 99, "protocol loses 99 quote atoms (0.99 token) per 1990-token sell when sliced");
    }

    // D-D01 / notes-d.md:13 (replay): expired orders stacked on one level must all be removed in one matching
    // call; no partial progress; gas-per-removal recorded.
    function test_P3_DD01_expiredStackGasAndNoPartialProgress() public {
        address base = address(baseToken);
        uint256 n = 300;
        BatchP3 b = new BatchP3();
        TokDecP3(base).mint(address(b), MIN * n);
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
            b.post(clob, a, 2); // maxLimitsPerTx = 2 in the contest base
            gPlace += g0 - gasleft();
        }
        vm.warp(block.timestamp + 1);
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, n);

        _fund(rescuer, base, 1 ether);
        _limit(rescuer, Side.SELL, 1 ether, 0.96 ether, 0, PO);
        _fund(victim, address(quoteToken), 10 ether);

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
        emit log_named_uint("gas to remove 1 expired order in a match (avg)", gSweep / n);
        assertGt(gSweep / n, 5_000);
        assertEq(clob.getLimit(0.95 ether, Side.SELL).numOrders, 0);
    }

    // ============================================================= NEW TESTS ========================

    // -----------------------------------------------------------------------------------------------
    // B-S13: a fee tier whose index is >= the number of packed rates silently yields a 0% fee.
    // The contest base packs only TWO rates (tiers 0 and 1) but the FeeTiers enum has THREE members
    // (ZERO, ONE, TWO). FEE_TIER_SETTER can assign tier TWO; getFeeAt(2) reads an unset slot => 0.
    // An account placed in tier TWO trades fee-free, while a tier-ZERO account pays 5 bps.
    // -----------------------------------------------------------------------------------------------
    function test_P3_BS13_feeTierAbovePackedYieldsZeroFee() public {
        // 1) library-level: packing 2 rates, index 2 reads zero (and only reverts at >= 15).
        FeeHarnessP3 h = new FeeHarnessP3();
        uint16[] memory fees = new uint16[](2);
        fees[0] = 5000;
        fees[1] = 2500;
        PackedFeeRates p = h.pack(fees);
        assertEq(h.at(p, 0), 5000);
        assertEq(h.at(p, 1), 2500);
        assertEq(h.at(p, 2), 0, "tier index past the packed rates => 0 fee");

        // 2) the LIVE deployment: FeeTiers.TWO is a valid enum value but maps to a 0 rate.
        assertEq(uint256(FeeTiers.TWO), 2);
        assertEq(accountManager.getSpotTakerFeeRateForTier(FeeTiers.TWO), 0, "live tier TWO taker rate is 0");
        assertEq(accountManager.getSpotTakerFeeRateForTier(FeeTiers.ZERO), 5000, "tier ZERO taker rate is 5 bps");

        // 3) end-to-end: a tier-ZERO taker pays 5 bps; after FEE_TIER_SETTER promotes the account to tier TWO
        //    it pays nothing on the same trade.
        address base = address(baseToken);
        _fund(honest, base, 10 ether);
        _limit(honest, Side.SELL, 10 ether, 0.9 ether, 0, GTC);
        _fund(attacker, address(quoteToken), 100 ether);

        ICLOB.PostFillOrderResult memory r0 = _fill(attacker, Side.BUY, 1 ether, 0.9 ether, true);
        assertGt(r0.takerFee, 0, "default tier charges a taker fee");

        address[] memory accts = new address[](1);
        accts[0] = attacker;
        FeeTiers[] memory tiers = new FeeTiers[](1);
        tiers[0] = FeeTiers.TWO;
        clobManager.setAccountFeeTiers(accts, tiers); // test contract == CLOBManager owner (FEE_TIER_SETTER)

        ICLOB.PostFillOrderResult memory r2 = _fill(attacker, Side.BUY, 1 ether, 0.9 ether, true);
        assertEq(r2.takerFee, 0, "tier TWO account trades fee-free");
        // harm in numbers: the fee owed at the tier-ZERO rate on 1 ether base is 1e18 * 5000 / 1e7 = 5e14 base wei;
        // the tier-TWO account pays 0 of it, so the protocol loses 100% of the taker fee (5 bps of the trade)
        uint256 owed = uint256(1 ether) * 5000 / 10_000_000;
        assertEq(uint256(r0.takerFee), owed, "tier ZERO pays 5e14 base wei on a 1 ether buy");
        assertEq(uint256(r0.takerFee) - uint256(r2.takerFee), 5e14, "protocol loses 5e14 base wei (0.05% of the 1 ether trade)");
        emit log_named_uint("tier ZERO taker fee (base wei)", uint256(r0.takerFee));
        emit log_named_uint("tier TWO  taker fee (base wei)", uint256(r2.takerFee));
    }

    // -----------------------------------------------------------------------------------------------
    // B-S14: when the book is full (maxNumLimitsPerSide price levels), posting one more-competitive order
    // evicts the WORST-priced resting order on that side. The eviction compares PRICE only and ignores size:
    // a min-size (0.005) order evicts an honest 10-ether order resting at a far (worst) price. The evicted
    // maker is credited (refunded) in full, but their order is gone and the attacker spent only the min size.
    // -----------------------------------------------------------------------------------------------
    function test_P3_BS14_minOrderEvictsLargeFarOrderWhenBookFull() public {
        address base = address(baseToken);
        uint256 cap = clob.maxNumLimitsPerSide(); // 1000 in the contest base

        // Honest maker fills the whole ask side: one BIG 10-ether order at the worst (highest) price,
        // and cap-1 min-size orders at better prices (distinct levels).
        uint256 bigPrice = 1 ether + (cap - 1) * TICK; // worst (highest) ask price
        uint256 honestBase = 10 ether + (cap - 1) * MIN + 1 ether;
        _fund(honest, base, honestBase);
        uint256 bigId = _limit(honest, Side.SELL, 10 ether, bigPrice, 0, GTC).orderId;
        for (uint256 j; j < cap - 1; j++) {
            _limit(honest, Side.SELL, MIN, 1 ether + j * TICK, 0, GTC);
        }
        assertEq(clob.getNumAsks(), cap, "ask side full");
        assertEq(clob.getOrder(bigId).amount, 10 ether, "big far order resting");
        uint256 honestBaseAfterPlacing = _bal(honest, base);

        // Attacker posts a single MIN ask at a better-than-worst price. No bids exist, so it will not cross.
        _fund(attacker, base, MIN);
        uint256 atkPrice = 1 ether - TICK; // 0.9999, more competitive than every honest ask
        _limit(attacker, Side.SELL, MIN, atkPrice, 0, GTC);

        // The worst (far, big) honest order was evicted and refunded in full; book is still at the cap.
        assertEq(clob.getOrder(bigId).amount, 0, "10-ether far order evicted by a 0.005 order");
        assertEq(clob.getNumAsks(), cap, "cap preserved: attacker's min order replaced the big one");
        assertEq(
            _bal(honest, base) - honestBaseAfterPlacing, 10 ether, "evicted maker refunded the full 10 ether base"
        );
        assertEq(_bal(attacker, base), 0, "attacker's 0.005 is locked in the resting order");
    }

    // -----------------------------------------------------------------------------------------------
    // A-D02: "maker fee charged on expiry refunds bundled in maker credits." Checking the behaviour:
    // an expired ASK is refunded to its owner as a BASE credit (_removeExpiredAsk), while on a BUY the maker
    // fee is only taken from the QUOTE (matching-side) credit. So the expiry refund is NOT fee-charged.
    // -----------------------------------------------------------------------------------------------
    function test_P3_AD02_noMakerFeeOnExpiryRefund() public {
        address base = address(baseToken);
        // makerX posts an ask that will expire; makerY posts a live ask above it.
        _fund(victim, base, 1 ether); // victim == expired-ask maker
        _limit(victim, Side.SELL, 1 ether, 0.9 ether, uint32(block.timestamp + 10), GTC);
        _fund(honest, base, 1 ether); // honest == live maker that actually fills
        _limit(honest, Side.SELL, 1 ether, 0.95 ether, 0, GTC);

        assertEq(_bal(victim, base), 0, "victim's base fully locked in the ask");
        uint256 honestQ0 = _bal(honest, address(quoteToken));

        // Let the victim's ask expire, then a taker buys through both prices.
        vm.warp(block.timestamp + 11);
        _fund(attacker, address(quoteToken), 100 ether);
        _fill(attacker, Side.BUY, 1 ether, 0.95 ether, true); // sweeps expired 0.9, fills live 0.95

        // The expired-ask maker got EXACTLY their base back (no fee skimmed from the refund).
        assertEq(_bal(victim, base), 1 ether, "expiry refund credited in full: no maker fee on the refund");
        assertEq(clob.getNumAsks(), 0, "both asks gone");
        // The live maker that actually filled WAS fee-charged on the quote proceeds (control).
        uint256 honestProceeds = _bal(honest, address(quoteToken)) - honestQ0;
        assertGt(honestProceeds, 0, "live maker received proceeds");
        assertLt(honestProceeds, 0.95 ether, "live maker's proceeds are net of the maker fee");
        emit log_named_uint("expired-ask maker base refund (wei)", _bal(victim, base));
        emit log_named_uint("live maker quote proceeds net of fee (wei)", honestProceeds);
    }

    // -----------------------------------------------------------------------------------------------
    // B-D01: attempt to bypass maxLimitsPerTx by spreading placements over many caller contracts in ONE tx.
    // The limits-placed counter lives in a single global transient slot (not keyed by caller), so every
    // child's placement increments the same budget. With maxLimitsPerTx = 2, the 3rd placement reverts even
    // though three different non-exempt contracts each place only one order. No bypass.
    // -----------------------------------------------------------------------------------------------
    function test_P3_BD01_limitCounterGlobalNoBypassAcrossContracts() public {
        address base = address(baseToken);
        // maxLimitsPerTx in the contest base is 2.
        PlacerP3[] memory placers = new PlacerP3[](3);
        for (uint256 i; i < 3; i++) {
            placers[i] = new PlacerP3();
            TokDecP3(base).mint(address(placers[i]), 1 ether);
            placers[i].depositAll(accountManager, base);
        }
        OrchestratorP3 orch = new OrchestratorP3();

        // Three distinct non-exempt callers, one placement each, all in one top-level tx -> 3rd reverts.
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        orch.spread(clob, placers, MIN, 1 ether, TICK);
        assertEq(clob.getNumAsks(), 0, "nothing posted: the whole orchestrated tx reverted");

        // Control: two placements in one tx succeed (within the per-tx budget).
        PlacerP3[] memory two = new PlacerP3[](2);
        two[0] = placers[0];
        two[1] = placers[1];
        orch.spread(clob, two, MIN, 1 ether, TICK);
        assertEq(clob.getNumAsks(), 2, "two placements across two callers in one tx are allowed");
    }

    // -----------------------------------------------------------------------------------------------
    // B-D02: amend to a new price/side cannot match without taker settlement. amend() forces POST_ONLY, and
    // _executeAmendNewOrder runs the POST_ONLY guard before any matching, so a crossing amend reverts
    // PostOnlyOrderWouldFill — no TransientMakerData credits are ever generated or stranded.
    // -----------------------------------------------------------------------------------------------
    function test_P3_BD02_amendCrossingNewPriceRevertsPostOnly() public {
        address base = address(baseToken);
        // Resting ask by honest at 0.95.
        _fund(honest, base, 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.95 ether, 0, GTC);
        uint256 honestBase0 = _bal(honest, base);

        // Victim rests a bid at 0.90, then tries to amend it UP to 0.96 (which would cross the 0.95 ask).
        _fund(victim, address(quoteToken), 100 ether);
        uint256 bidId = _limit(victim, Side.BUY, 1 ether, 0.9 ether, 0, GTC).orderId;

        ICLOB.AmendArgs memory cross = ICLOB.AmendArgs({
            orderId: bidId,
            amountInBase: 1 ether,
            price: 0.96 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(victim);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        clob.amend(victim, cross);

        // Nothing matched: the honest ask is untouched and no phantom credits exist.
        assertEq(clob.getOrder(bidId).price, 0.9 ether, "bid unchanged after the reverted crossing amend");
        assertEq(clob.getOrder(bidId).amount, 1 ether);
        assertEq(_bal(honest, base), honestBase0, "resting ask maker got no phantom settlement");
        assertEq(clob.getNumAsks(), 1, "ask still rests");

        // A non-crossing amend (move the bid to 0.94, still below the ask) succeeds and still does not match.
        ICLOB.AmendArgs memory ok = ICLOB.AmendArgs({
            orderId: bidId,
            amountInBase: 1 ether,
            price: 0.94 ether,
            cancelTimestamp: 0,
            side: Side.BUY,
            limitOrderType: PO
        });
        vm.prank(victim);
        clob.amend(victim, ok);
        assertEq(clob.getOrder(bidId).price, 0.94 ether, "non-crossing amend repriced the bid");
        assertEq(clob.getNumAsks(), 1, "still no match");
        assertEq(_bal(honest, base), honestBase0, "ask maker still untouched");
    }

    // -----------------------------------------------------------------------------------------------
    // D-D03: AccountManager.deposit credits the account BEFORE transferFrom pulls the tokens. A fee-on-transfer
    // token therefore over-credits: two users deposit 100 each and are credited 100 each, but AM only holds
    // 198, so the second withdrawer cannot be paid their full balance.
    // -----------------------------------------------------------------------------------------------
    function test_P3_DD03_feeOnTransferOverCredits() public {
        FoTTokenP3 t = new FoTTokenP3();
        address u1 = makeAddr("fotP3_1");
        address u2 = makeAddr("fotP3_2");
        t.mint(u1, 100 ether);
        t.mint(u2, 100 ether);

        vm.startPrank(u1);
        t.approve(address(accountManager), 100 ether);
        accountManager.deposit(u1, address(t), 100 ether);
        vm.stopPrank();
        vm.startPrank(u2);
        t.approve(address(accountManager), 100 ether);
        accountManager.deposit(u2, address(t), 100 ether);
        vm.stopPrank();

        assertEq(accountManager.getAccountBalance(u1, address(t)), 100 ether, "u1 credited full 100");
        assertEq(accountManager.getAccountBalance(u2, address(t)), 100 ether, "u2 credited full 100");
        assertEq(t.balanceOf(address(accountManager)), 198 ether, "AM holds only 198 for 200 credited");

        vm.prank(u1);
        accountManager.withdraw(u1, address(t), 100 ether);
        vm.prank(u2);
        vm.expectRevert(); // AM is short: second withdrawer cannot be paid in full
        accountManager.withdraw(u2, address(t), 100 ether);
        assertEq(t.balanceOf(address(accountManager)), 98 ether, "u2 is left unable to claim 2 of their 100");
        // harm (step 5a): u1 backed only 99 but withdrew 100 (+1 ether); u2 backed 99 but can recover only 98,
        // and 2 ether (2% of u2's 100 deposit) of u2's credit is unbacked and cannot leave.
        assertEq(t.balanceOf(u1), 100 ether, "u1 got 100 back for 99 delivered");
        vm.prank(u2);
        accountManager.withdraw(u2, address(t), 98 ether);
        assertEq(t.balanceOf(u2), 98 ether, "u2 recovers only 98 of 100");
        assertEq(accountManager.getAccountBalance(u2, address(t)), 2 ether, "u2 keeps 2 ether of credit");
        assertEq(t.balanceOf(address(accountManager)), 0, "nothing left in AM to back it");
        vm.prank(u2);
        vm.expectRevert();
        accountManager.withdraw(u2, address(t), 2 ether);
        vm.prank(u2);
        vm.expectRevert();
        accountManager.withdraw(u2, address(t), 1);
        assertEq(int256(100 ether) - int256(t.balanceOf(u2)), 2 ether, "u2's loss: 2 ether");
    }
}

/// Places several limit orders in ONE call (for the D-D01 replay).
contract BatchP3 {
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
}
