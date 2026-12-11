// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {Vm} from "forge-std/Test.sol";
import {IAllowanceTransfer} from "@permit2/interfaces/IAllowanceTransfer.sol";
import {IEIP712} from "@permit2/interfaces/IEIP712.sol";

/// Helper that posts limit orders on its own behalf (used to exercise per-tx transient state inside one call)
contract KPoster {
    function post(ICLOB c, uint256 n, uint256 startPrice, uint256 amt) external {
        for (uint256 i; i < n; ++i) {
            c.postLimitOrder(
                address(this),
                ICLOB.PostLimitOrderArgs({
                    amountInBase: amt,
                    price: startPrice + i * 0.0001 ether,
                    cancelTimestamp: 0,
                    side: Side.BUY,
                    clientOrderId: 0,
                    limitOrderType: ICLOB.LimitOrderType.POST_ONLY
                })
            );
        }
    }
}

/// Runs two posters inside ONE top-level call so they share the per-tx transient state
contract KOrch {
    function run(KPoster a, uint256 na, uint256 pa, KPoster b, uint256 nb, uint256 pb, ICLOB c, uint256 amt)
        external
        returns (bool bOk)
    {
        a.post(c, na, pa, amt);
        try b.post(c, nb, pb, amt) {
            bOk = true;
        } catch {
            bOk = false;
        }
    }

    function runOne(KPoster a, uint256 na, uint256 pa, ICLOB c, uint256 amt) external returns (bool ok) {
        try a.post(c, na, pa, amt) {
            ok = true;
        } catch {
            ok = false;
        }
    }
}

contract KArmTest is PoCTestBase {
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

    function _fill(ICLOB c, address user, Side side, uint256 priceLimit, uint256 amt, bool isBase)
        internal
        returns (ICLOB.PostFillOrderResult memory r)
    {
        vm.prank(user);
        r = c.postFillOrder(
            user,
            ICLOB.PostFillOrderArgs({
                amount: amt,
                priceLimit: priceLimit,
                side: side,
                amountIsBase: isBase,
                fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
            })
        );
    }

    function _countBidLevels(ICLOB c) internal view returns (uint256 n) {
        (uint256 p,) = c.getTOB();
        while (p != 0) {
            n++;
            p = CLOB(address(c)).getNextSmallestPrice(p, Side.BUY);
        }
    }

    // ------------------------------------------------------------------ K-01
    /// maxNumLimitsPerSide (1000 in the test deployment) is enforced with `bidTree.size() == max` and the
    /// eviction removes ONE order of the worst level. If the worst level holds 2 orders, the level survives,
    /// the new level is inserted, the tree reaches max+1 and the `==` check never fires again.
    function test_K01_priceLevelCapBypassed() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0]; // honest makers (whitelisted by the base setup so they can build the book)
        address mm2 = users[1];
        address attacker = makeAddr("attacker"); // ordinary, not whitelisted
        address late = users[2];

        _fund(mm, address(quoteToken), 1000 ether);
        _fund(mm2, address(quoteToken), 1000 ether);
        _fund(attacker, address(quoteToken), 10 ether);
        _fund(late, address(quoteToken), 1000 ether);

        // worst level (1 tick) holds two orders: very common in a real book
        _limit(c, mm, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, mm2, Side.BUY, TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        for (uint256 i = 2; i <= 1000; ++i) {
            _limit(c, mm, Side.BUY, i * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        }
        assertEq(_countBidLevels(c), 1000, "book full: 1000 bid levels");
        assertEq(CLOB(address(clob)).maxNumLimitsPerSide(), 1000);

        // attacker posts one bid at a new better level: evicts only one order of the worst level
        vm.recordLogs();
        _limit(c, attacker, Side.BUY, 1001 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(_countBidLevels(c), 1001, "cap exceeded: 1001 levels");
        // the evicted maker gets no AccountCredited event (creditAccountNoEvent) -> K-S05
        bytes32 credited = keccak256("AccountCredited(uint256,address,address,uint256)");
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == credited) {
                assertTrue(address(uint160(uint256(logs[i].topics[2]))) != mm2, "no credit event for evicted maker");
            }
        }

        // from now on the cap is dead: nobody is evicted, levels grow without bound
        uint256 bidsBefore = c.getNumBids();
        for (uint256 i = 1002; i <= 1050; ++i) {
            _limit(c, late, Side.BUY, i * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        }
        assertEq(_countBidLevels(c), 1050, "1050 levels on a side capped at 1000");
        assertEq(c.getNumBids(), bidsBefore + 49, "no eviction happened for 49 new levels");
        // the worst order is still on the book
        assertEq(c.getLimit(TICK, Side.BUY).numOrders, 1);
        emit log_named_uint("bid levels on a side capped at 1000", _countBidLevels(c));
    }

    // ------------------------------------------------------------------ K-02
    /// A partial fill can leave a resting maker order far below minLimitOrderAmountInBase; the natspec of
    /// setMinLimitOrderAmountInBase says reducing an order below the minimum cancels it. An ordinary user
    /// self-fills his own min-size orders to leave 1-wei orders on many levels at the top of the book.
    function test_K02_dustOrdersBelowMinRemainOnBook() external {
        ICLOB c = ICLOB(abCLOB); // quote tokenA, base tokenB, maxLimitsPerTx 20, min 0.005 ether, lot 1
        address attacker = makeAddr("attacker");
        address victimMaker = makeAddr("victimMaker");
        address victimTaker = makeAddr("victimTaker");
        _fund(attacker, address(tokenA), 1 ether);
        _fund(attacker, address(tokenB), 1 ether);
        _fund(victimMaker, address(tokenB), 100 ether);
        _fund(victimTaker, address(tokenA), 100 ether);

        _limit(c, victimMaker, Side.SELL, 1 ether, 10 ether, ICLOB.LimitOrderType.POST_ONLY, 0);

        // baseline: the victim's fill without dust on the book
        uint256 baseGas = _baselineGas(c, victimTaker);

        uint256 aQ0 = accountManager.getAccountBalance(attacker, address(tokenA));
        uint256 aB0 = accountManager.getAccountBalance(attacker, address(tokenB));

        uint256 N = 19;
        uint256[] memory ids = new uint256[](N);
        for (uint256 i; i < N; ++i) {
            uint256 p = 0.9 ether - i * TICK; // each new level is the new best ask
            ids[i] = _limit(c, attacker, Side.SELL, p, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
            _fill(c, attacker, Side.BUY, p, MINAMT - 1, true); // self-fill leaves 1 wei resting
        }
        for (uint256 i; i < N; ++i) {
            Order memory o = c.getOrder(ids[i]);
            assertEq(o.amount, 1, "1 wei order rests on the book");
            assertLt(o.amount, MINAMT);
        }
        assertEq(c.getNumAsks(), N + 1);

        _logCost(attacker, aQ0, aB0);
        // capital left at risk: N wei of base instead of N * min
        emit log_named_uint("base locked in dust orders", N);
        emit log_named_uint("base a min-compliant flood would lock", N * MINAMT);
        // harm in numbers (05b): base the attacker keeps at risk vs a min-compliant flood
        uint256 dustBase;
        for (uint256 i; i < N; ++i) {
            dustBase += c.getOrder(ids[i]).amount;
        }
        assertEq(dustBase, N, "attacker locks only N wei of base on N top-of-book levels");
        assertEq(N * MINAMT / dustBase, MINAMT, "a min-compliant flood would need 5e15x more base");

        // victim taker now has to walk all dust levels; they give him 0 quote-worth each
        uint256 g = gasleft();
        ICLOB.PostFillOrderResult memory r = _fill(c, victimTaker, Side.BUY, 1 ether, 1 ether, true);
        uint256 used = g - gasleft();
        emit log_named_uint("victim fill gas through dust levels", used);
        emit log_named_uint("victim fill gas without dust", baseGas);
        emit log_named_uint("extra gas per dust order", (used - baseGas) / N);
        assertGt(used, baseGas * 5);
        // harm in numbers (05b): gas the victim taker pays per dust order
        assertGe((used - baseGas) / N, 50_000, "victim taker pays >= 50k extra gas per dust order walked");
        assertEq(uint256(r.baseTokenAmountTraded), 1 ether);
        assertEq(c.getNumAsks(), 1);
    }

    function _baselineGas(ICLOB c, address victimTaker) internal returns (uint256 baseGas) {
        uint256 snap = vm.snapshotState();
        uint256 g0 = gasleft();
        _fill(c, victimTaker, Side.BUY, 1 ether, 1 ether, true);
        baseGas = g0 - gasleft();
        vm.revertToState(snap);
    }

    function _logCost(address attacker, uint256 aQ0, uint256 aB0) internal {
        uint256 costQ = aQ0 - accountManager.getAccountBalance(attacker, address(tokenA));
        uint256 aB1 = accountManager.getAccountBalance(attacker, address(tokenB));
        emit log_named_uint("attacker quote cost (fees+rounding, wei)", costQ);
        emit log_named_uint("attacker base cost (wei)", aB0 > aB1 ? aB0 - aB1 : 0);
    }

    // ------------------------------------------------------------------ K-03
    /// ZeroCostTrade check in _processLimitBidOrder/_processLimitAskOrder uses bitwise AND:
    /// `base != quote && base & quote == 0`. Any crossing limit order whose base and quote amounts share no
    /// set bit reverts although both amounts are non-zero. The same trade as a fill order succeeds.
    function test_K03_bitwiseZeroCostCheckRevertsValidLimitOrder() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address taker = users[1];
        uint256 amt = 2 ** 53; // 0.009007 ether base, above min 0.005 ether
        uint256 price = 2 ether; // multiple of tick
        _fund(maker, address(baseToken), 1 ether);
        _fund(taker, address(quoteToken), 1 ether);

        _limit(c, maker, Side.SELL, price, amt, ICLOB.LimitOrderType.POST_ONLY, 0);
        uint256 quote = amt * price / 1 ether; // 2**54
        assertEq(amt & quote, 0);
        assertGt(quote, 0);

        // GTC limit bid crossing the ask fully: reverts ZeroCostTrade
        vm.prank(taker);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        c.postLimitOrder(
            taker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        );

        // the same trade as a fill order works
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, price, amt, true);
        assertEq(uint256(r.baseTokenAmountTraded), amt);
        assertEq(uint256(-r.quoteTokenAmountTraded), quote);
    }

    function test_K03b_askSideFalseRevert() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address taker = users[1];
        uint256 amt = 2 ** 53;
        uint256 price = 0.5 ether; // quote = 2**52, disjoint bits with 2**53
        _fund(maker, address(quoteToken), 1 ether);
        _fund(taker, address(baseToken), 1 ether);
        _limit(c, maker, Side.BUY, price, amt, ICLOB.LimitOrderType.POST_ONLY, 0);
        vm.prank(taker);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        c.postLimitOrder(
            taker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amt,
                price: price,
                cancelTimestamp: 0,
                side: Side.SELL,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        );
    }

    // ------------------------------------------------------------------ K-04
    /// amend() with the same side and price takes the amount-only path, which never writes
    /// args.cancelTimestamp. A maker that amends to make the order expire keeps an order with no expiry,
    /// which is filled later at the stale price.
    function test_K04_amendAmountIgnoresCancelTimestamp() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address taker = users[1];
        _fund(maker, address(quoteToken), 10 ether);
        _fund(taker, address(baseToken), 10 ether);

        // counterfactual (05b): the same expiry honoured -> the same late fill trades nothing with the maker
        {
            uint256 snap = vm.snapshotState();
            _limit(c, maker, Side.BUY, 1 ether, 2 ether, ICLOB.LimitOrderType.POST_ONLY, uint32(block.timestamp + 1 hours));
            vm.warp(block.timestamp + 7 days);
            uint256 mbBefore = accountManager.getAccountBalance(maker, address(baseToken));
            vm.prank(taker);
            try c.postFillOrder(
                taker,
                ICLOB.PostFillOrderArgs({
                    amount: 2 ether,
                    priceLimit: 1 ether,
                    side: Side.SELL,
                    amountIsBase: true,
                    fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
                })
            ) {} catch {}
            assertEq(accountManager.getAccountBalance(maker, address(baseToken)), mbBefore, "honoured expiry: 0 filled");
            vm.revertToState(snap);
        }

        uint256 id = _limit(c, maker, Side.BUY, 1 ether, 1 ether, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;

        uint32 expiry = uint32(block.timestamp + 1 hours);
        vm.prank(maker);
        c.amend(
            maker,
            ICLOB.AmendArgs({
                orderId: id,
                amountInBase: 2 ether,
                price: 1 ether,
                cancelTimestamp: expiry,
                side: Side.BUY,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        assertEq(c.getOrder(id).cancelTimestamp, 0, "amend left the order with no expiry");
        assertEq(c.getOrder(id).amount, 2 ether);

        // a week later, well past the requested expiry, the order is still filled at the old price
        vm.warp(block.timestamp + 7 days);
        uint256 mB0 = accountManager.getAccountBalance(maker, address(baseToken));
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.SELL, 1 ether, 2 ether, true);
        assertEq(uint256(-r.baseTokenAmountTraded), 2 ether, "filled 2 base after requested expiry");
        assertGt(accountManager.getAccountBalance(maker, address(baseToken)), mB0);
        // harm in numbers (05b): the maker's whole 2-base order (2 quote) trades after the expiry he set
        uint256 makerRate = accountManager.getSpotMakerFeeRateForTier(accountManager.getFeeTier(maker));
        uint256 makerFee = 2 ether * makerRate / 10_000_000;
        assertEq(
            accountManager.getAccountBalance(maker, address(baseToken)) - mB0,
            2 ether - makerFee,
            "maker forced to buy 2 base (less maker fee) after his requested expiry"
        );
        assertEq(
            accountManager.getAccountBalance(maker, address(quoteToken)),
            10 ether - 2 ether,
            "maker paid 2 quote (20% of his 10-quote deposit) at the stale price; expected 0 traded"
        );
        // control: the same expiry set through the price-change path is honoured
    }

    // ------------------------------------------------------------------ seen items
    /// K-S01: 4naly3er M-1 (no code check in SafeTransferLib) does not hold for the vendored solady
    function test_KS01_depositOfCodelessTokenReverts() external {
        address attacker = makeAddr("attacker");
        address future = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        assertEq(future.code.length, 0);
        vm.prank(attacker);
        vm.expectRevert(); // TransferFromFailed
        accountManager.deposit(attacker, future, 1_000_000 ether);
    }

    /// K-S02: the per-tx limit counter is one slot per market, shared by every caller in the tx
    function test_KS02_limitCounterSharedAcrossCallers() external {
        ICLOB c = ICLOB(address(clob)); // maxLimitsPerTx = 2
        KPoster exempt = new KPoster();
        KPoster plain = new KPoster();
        address[] memory a = new address[](1);
        a[0] = address(exempt);
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(a, t);
        _fund(address(exempt), address(quoteToken), 10 ether);
        _fund(address(plain), address(quoteToken), 10 ether);

        KOrch o = new KOrch();
        // control: plain alone in a tx may place 2 (maxLimitsPerTx)
        assertTrue(o.runOne(plain, 2, 500 * TICK, c, MINAMT), "plain alone: 2 limits ok");
        // same tx: exempt places 3, then plain cannot place even 1
        bool ok = o.run(exempt, 3, TICK, plain, 1, 10 * TICK, c, MINAMT);
        assertFalse(ok, "plain blocked by limits it did not place");
    }

    /// K-S03: uint8 counter: after an exempt caller placed 255+ limits, a non-exempt caller in the same tx
    function test_KS03_counterWrapForExemptCaller() external {
        ICLOB c = ICLOB(address(clob));
        KPoster exempt = new KPoster();
        KPoster plain = new KPoster();
        address[] memory a = new address[](1);
        a[0] = address(exempt);
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(a, t);
        _fund(address(exempt), address(quoteToken), 100 ether);
        _fund(address(plain), address(quoteToken), 100 ether);
        KOrch o = new KOrch();
        // control: plain may not place 3 in one tx
        assertFalse(o.runOne(plain, 3, 600 * TICK, c, MINAMT), "control: 3 > maxLimitsPerTx blocked");
        // after 256 exempt placements in the same tx the uint8 counter reads 0 again
        bool ok = o.run(exempt, 256, TICK, plain, 2, 300 * TICK, c, MINAMT);
        if (ok) emit log("non-exempt caller placed 2 limits after counter wrap");
        else emit log("non-exempt caller blocked after counter wrap");
    }

    /// K-S04: partial fills of a bid leave unbacked-by-ledger surplus (AM holds more than sum of claims)
    function test_KS04_bidPartialFillRoundingSurplus() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address taker = users[1];
        _fund(maker, address(quoteToken), 10 ether);
        _fund(taker, address(baseToken), 10 ether);
        uint256 price = 0.3333 ether;
        uint256 id = _limit(c, maker, Side.BUY, price, 0.01 ether + 7, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        for (uint256 i; i < 3; ++i) {
            _fill(c, taker, Side.SELL, price, 0.001 ether + 1, true);
        }
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(maker);
        c.cancel(maker, ICLOB.CancelArgs(ids));
        uint256 held = quoteToken.balanceOf(address(accountManager));
        uint256 owed = accountManager.getAccountBalance(maker, address(quoteToken))
            + accountManager.getAccountBalance(taker, address(quoteToken)) + accountManager.getUnclaimedFees(address(quoteToken));
        emit log_named_uint("quote surplus in AM (wei)", held - owed);
        assertGe(held, owed);
    }

    /// K-S06: router fallback swallows calls to functions that do not exist
    function test_KS06_routerFallbackSwallowsUnknownCalls() external {
        (bool ok, bytes memory ret) = address(router).call(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertTrue(ok);
        assertEq(ret.length, 0);
    }

    /// K-S07: expired best ask blocks POST_ONLY bids (and post-only amends) at or above its price
    function test_KS07_expiredAskBlocksPostOnly() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address bidder = users[1];
        _fund(maker, address(baseToken), 1 ether);
        _fund(bidder, address(quoteToken), 10 ether);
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
    }

    /// K-S08: lot size can never be changed: CLOBManager has no setter for CLOB.setLotSizeInBase
    function test_KS08_lotSizeSetterUnreachable() external {
        (bool ok,) = address(clobManager).call(
            abi.encodeWithSignature("setLotSizesInBase(address[],uint256[])", new address[](0), new uint256[](0))
        );
        assertFalse(ok);
        vm.expectRevert(CLOB.ManagerUnauthorized.selector);
        clob.setLotSizeInBase(100);
    }

    /// K-S09: matching a 1-wei order pays 0 quote (multi-level fill hides it from the ZeroCostTrade check)
    function test_KS09_freeBaseOnTinyMatch() external {
        ICLOB c = ICLOB(abCLOB);
        address attacker = makeAddr("attacker");
        address taker = makeAddr("taker");
        _fund(attacker, address(tokenB), 1 ether);
        _fund(attacker, address(tokenA), 1 ether);
        _fund(taker, address(tokenA), 10 ether);
        _limit(c, attacker, Side.SELL, 0.5 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _fill(c, attacker, Side.BUY, 0.5 ether, MINAMT - 1, true);
        _limit(c, attacker, Side.SELL, 0.6 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, 0.6 ether, MINAMT + 1, true);
        emit log_named_int("quote paid", r.quoteTokenAmountTraded);
        emit log_named_int("base got", r.baseTokenAmountTraded);
    }

    /// K-S10: spotDepositPermit2 calls permit2.permit unconditionally; anyone who copies the signature from
    /// the mempool and submits it first makes the user's router call revert (griefing only, no loss)
    function test_KS10_permitFrontrunGriefsDeposit() external {
        tokenA.mint(jb, 10 ether);
        vm.prank(jb);
        tokenA.approve(address(permit2), type(uint256).max);
        IAllowanceTransfer.PermitSingle memory ps = IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: address(tokenA),
                amount: uint160(1 ether),
                expiration: uint48(block.timestamp + 1 days),
                nonce: 0
            }),
            spender: address(router),
            sigDeadline: block.timestamp + 1 days
        });
        bytes32 h = keccak256(
            abi.encode(
                _PERMIT_SINGLE_TYPEHASH, keccak256(abi.encode(_PERMIT_DETAILS_TYPEHASH, ps.details)), ps.spender, ps.sigDeadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", IEIP712(address(permit2)).DOMAIN_SEPARATOR(), h));
        (uint8 v, bytes32 r, bytes32 s_) = vm.sign(jbKey, digest);
        bytes memory sig = abi.encodePacked(r, s_, v);

        address griefer = makeAddr("griefer");
        vm.prank(griefer);
        permit2.permit(jb, ps, sig); // front-run with the user's own signature
        vm.prank(jb);
        vm.expectRevert(bytes4(keccak256("InvalidNonce()"))); // reverts inside permit2.permit
        router.spotDepositPermit2(address(tokenA), uint160(1 ether), ps, sig);
    }
}
