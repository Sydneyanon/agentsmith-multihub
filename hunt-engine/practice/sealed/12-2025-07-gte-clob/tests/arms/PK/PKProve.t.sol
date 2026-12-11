// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {FeeTiers} from "contracts/clob/types/FeeData.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {Vm} from "forge-std/Test.sol";

/// Fee-on-transfer test token (1% burned on every transfer). Not a protocol contract.
contract PKFeeOnTransferToken is ERC20Harness {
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

/// Posts POST_ONLY bids on its own behalf
contract PKPoster {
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
contract PKOrch {
    function run(PKPoster a, uint256 na, uint256 pa, PKPoster b, uint256 nb, uint256 pb, ICLOB c, uint256 amt)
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

    function runOne(PKPoster a, uint256 na, uint256 pa, ICLOB c, uint256 amt) external returns (bool ok) {
        try a.post(c, na, pa, amt) {
            ok = true;
        } catch {
            ok = false;
        }
    }
}

contract PKProveTest is PoCTestBase {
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

    function _exempt(address who) internal {
        address[] memory a = new address[](1);
        a[0] = who;
        bool[] memory t = new bool[](1);
        t[0] = true;
        clobManager.setMaxLimitsExempt(a, t);
    }

    /// builds a full 1000-level bid book on `clob`; the worst level (1 tick) holds one order of `worst`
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

    // ------------------------------------------------------------------ K-S01
    function test_PKS01_depositOfCodelessTokenReverts() external {
        address attacker = makeAddr("attacker");
        address future = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        assertEq(future.code.length, 0);
        vm.prank(attacker);
        vm.expectRevert(); // TransferFromFailed
        accountManager.deposit(attacker, future, 1_000_000 ether);
        assertEq(accountManager.getAccountBalance(attacker, future), 0, "no phantom credit");
    }

    // ------------------------------------------------------------------ K-S02
    function test_PKS02_limitCounterSharedAcrossCallers() external {
        ICLOB c = ICLOB(address(clob)); // maxLimitsPerTx = 2
        PKPoster exempt = new PKPoster();
        PKPoster plain = new PKPoster();
        _exempt(address(exempt));
        _fund(address(exempt), address(quoteToken), 10 ether);
        _fund(address(plain), address(quoteToken), 10 ether);
        PKOrch o = new PKOrch();
        assertTrue(o.runOne(plain, 2, 500 * TICK, c, MINAMT), "control: plain alone places 2");
        bool ok = o.run(exempt, 3, TICK, plain, 1, 10 * TICK, c, MINAMT);
        assertFalse(ok, "plain blocked from placing even 1 after exempt placed 3 in the same tx");
    }

    // ------------------------------------------------------------------ K-S03
    function test_PKS03_counterWrapForExemptCaller() external {
        ICLOB c = ICLOB(address(clob));
        PKPoster exempt = new PKPoster();
        PKPoster plain = new PKPoster();
        _exempt(address(exempt));
        _fund(address(exempt), address(quoteToken), 100 ether);
        _fund(address(plain), address(quoteToken), 100 ether);
        PKOrch o = new PKOrch();
        assertFalse(o.runOne(plain, 3, 600 * TICK, c, MINAMT), "control: plain cannot place 3");
        // 255 exempt placements: plain blocked (no wrap yet)
        uint256 snap = vm.snapshotState();
        assertFalse(o.run(exempt, 255, TICK, plain, 1, 300 * TICK, c, MINAMT), "255 exempt: plain blocked");
        vm.revertToState(snap);
        // 256 exempt placements: counter stored as 256 reads as uint8 0 -> plain may place 2 again
        assertTrue(o.run(exempt, 256, TICK, plain, 2, 300 * TICK, c, MINAMT), "256 exempt: plain places 2");
        // plain is still capped at its own max (3rd reverts)
        vm.revertToState(snap);
        assertFalse(o.run(exempt, 256, TICK, plain, 3, 300 * TICK, c, MINAMT), "256 exempt: plain 3 blocked");
    }

    // ------------------------------------------------------------------ K-S04
    function test_PKS04_bidPartialFillRoundingSurplus() external {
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
        assertGt(held, owed, "AM holds quote owed to nobody");
        // harm in numbers (05b): surplus = quote locked at post - 3 rounded-down fill payouts - cancel refund
        uint256 locked = (0.01 ether + 7) * price / 1 ether;
        uint256 perFill = (0.001 ether + 1) * price / 1 ether;
        uint256 refund = (0.01 ether + 7 - 3 * (0.001 ether + 1)) * price / 1 ether;
        uint256 expected = locked - 3 * perFill - refund;
        assertEq(held - owed, expected, "surplus equals the rounding the test computes");
        assertEq(expected, 1, "1 wei of quote (of 3.333e15 locked) is owed to nobody: dust, < 1 wei per fill");
    }

    // ------------------------------------------------------------------ K-S05
    function test_PKS05_evictionRefundEmitsNoCreditEvent() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0];
        address worst = users[1];
        address newcomer = makeAddr("newcomer");
        _fullBidBook(mm, worst);
        _fund(newcomer, address(quoteToken), 10 ether);
        uint256 balBefore = accountManager.getAccountBalance(worst, address(quoteToken));
        vm.recordLogs();
        _limit(c, newcomer, Side.BUY, 1001 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 refund = accountManager.getAccountBalance(worst, address(quoteToken)) - balBefore;
        assertEq(refund, MINAMT * TICK / 1 ether, "evicted maker credited");
        bytes32 credited = keccak256("AccountCredited(uint256,address,address,uint256)");
        uint256 creditEventsForWorst;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == credited && address(uint160(uint256(logs[i].topics[2]))) == worst) {
                creditEventsForWorst++;
            }
        }
        assertEq(creditEventsForWorst, 0, "no AccountCredited event for the evicted maker's balance change");
    }

    // ------------------------------------------------------------------ K-S06
    function test_PKS06_routerFallbackSwallowsUnknownCalls() external {
        address user = makeAddr("user");
        vm.prank(user);
        (bool ok, bytes memory ret) =
            address(router).call(abi.encodeWithSignature("multicall(bytes[])", new bytes[](0)));
        assertTrue(ok, "unknown selector succeeds");
        assertEq(ret.length, 0);
        vm.prank(user);
        (ok,) = address(router).call(abi.encodeWithSignature("spotWithdrawAll(address)", address(tokenA)));
        assertTrue(ok, "another non-existent function also succeeds");
    }

    // ------------------------------------------------------------------ K-S07
    function test_PKS07_expiredAskBlocksPostOnly() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address bidder = users[1];
        _fund(maker, address(baseToken), 1 ether);
        _fund(bidder, address(quoteToken), 10 ether);
        uint256 id = _limit(
            c, maker, Side.SELL, 1 ether, 0.01 ether, ICLOB.LimitOrderType.POST_ONLY, uint32(block.timestamp + 10)
        ).orderId;
        uint256 bidId = _limit(c, bidder, Side.BUY, 0.5 ether, 0.01 ether, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        vm.warp(block.timestamp + 100);
        assertTrue(c.getOrder(id).cancelTimestamp < block.timestamp, "ask expired");
        (, uint256 bestAsk) = c.getTOB();
        assertEq(bestAsk, 1 ether, "expired ask still best ask");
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
        // post-only amend to the crossing price is blocked too
        vm.prank(bidder);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        c.amend(
            bidder,
            ICLOB.AmendArgs({
                orderId: bidId,
                amountInBase: 0.01 ether,
                price: 1 ether,
                cancelTimestamp: 0,
                side: Side.BUY,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        // harm in numbers: none in amounts (availability only). Nobody's balance moves: the maker's base stays locked
        // in its own (expired) order and the bidder's quote stays in its own account.
        assertEq(accountManager.getAccountBalance(bidder, address(quoteToken)), 10 ether - 0.005 ether,
            "bidder: only its own resting 0.5-price bid is locked, no funds lost");
        assertEq(accountManager.getAccountBalance(maker, address(baseToken)), 1 ether - 0.01 ether,
            "maker: only its expired ask is locked, no funds lost");
    }

    // ------------------------------------------------------------------ K-S08
    function test_PKS08_lotSizeSetterUnreachable() external {
        // owner of the manager (this) tries every plausible manager entry point: none exists
        (bool ok,) = address(clobManager).call(
            abi.encodeWithSignature("setLotSizesInBase(address[],uint256[])", new address[](0), new uint256[](0))
        );
        assertFalse(ok);
        (ok,) = address(clobManager).call(abi.encodeWithSignature("setLotSizeInBase(uint256)", 100));
        assertFalse(ok);
        vm.expectRevert(CLOB.ManagerUnauthorized.selector);
        clob.setLotSizeInBase(100);
        assertEq(clob.getLotSizeInBase(), 1, "lot size unchanged");
        // harm in numbers: none in amounts (availability only): a configuration knob is unreachable, no balance moves
    }

    // ------------------------------------------------------------------ K-S09
    function test_PKS09_freeBaseOnTinyMatch() external {
        ICLOB c = ICLOB(abCLOB);
        address attacker = makeAddr("attacker");
        address taker = makeAddr("taker");
        _fund(attacker, address(tokenB), 1 ether);
        _fund(attacker, address(tokenA), 1 ether);
        _fund(taker, address(tokenA), 10 ether);
        uint256 dustId = _limit(c, attacker, Side.SELL, 0.5 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0).orderId;
        _fill(c, attacker, Side.BUY, 0.5 ether, MINAMT - 1, true);
        assertEq(c.getOrder(dustId).amount, 1, "1 wei ask rests");
        _limit(c, attacker, Side.SELL, 0.6 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        uint256 attackerQuoteBefore = accountManager.getAccountBalance(attacker, address(tokenA));
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, 0.6 ether, MINAMT + 1, true);
        emit log_named_int("quote paid", r.quoteTokenAmountTraded);
        emit log_named_int("base got", r.baseTokenAmountTraded);
        assertEq(uint256(r.baseTokenAmountTraded), MINAMT + 1);
        assertEq(uint256(-r.quoteTokenAmountTraded), MINAMT * 0.6 ether / 1 ether, "the 1 wei match paid 0 quote");
        // maker of the dust order got nothing for its 1 wei base (only the 0.6 level paid)
        uint256 gained = accountManager.getAccountBalance(attacker, address(tokenA)) - attackerQuoteBefore;
        assertLe(gained, MINAMT * 0.6 ether / 1 ether);
        // harm in numbers: the dust maker hands the taker exactly 1 wei base for exactly 0 quote
        uint256 quoteForTwoLevels = uint256(-r.quoteTokenAmountTraded);
        uint256 quoteForSecondLevel = MINAMT * 0.6 ether / 1 ether;
        assertEq(quoteForTwoLevels - quoteForSecondLevel, 0, "dust maker received 0 quote for its 1 wei base");
        assertEq(uint256(r.baseTokenAmountTraded) - MINAMT, 1, "taker received 1 wei base from the dust order");
        // the fair price of that 1 wei is 0.5 wei of quote: below 1 wei, so the loss is dust and does not grow
        // per match beyond 1 wei base; 1e15 matches would be needed to reach 0.001 base
        assertEq(uint256(0.5 ether) * 1 / 1 ether, 0, "fair quote for 1 wei at 0.5 rounds to 0 anyway");
    }

    // ------------------------------------------------------------------ K-S11
    function test_PKS11_feeOnTransferOverCredit() external {
        PKFeeOnTransferToken fot = new PKFeeOnTransferToken();
        address attacker = makeAddr("attacker");
        address victim = makeAddr("victim");
        fot.mint(attacker, 100 ether);
        fot.mint(victim, 100 ether);
        vm.prank(attacker);
        fot.approve(address(accountManager), type(uint256).max);
        vm.prank(victim);
        fot.approve(address(accountManager), type(uint256).max);

        vm.prank(attacker);
        accountManager.deposit(attacker, address(fot), 100 ether);
        assertEq(accountManager.getAccountBalance(attacker, address(fot)), 100 ether, "credited 100");
        assertEq(fot.balanceOf(address(accountManager)), 99 ether, "received 99");

        vm.prank(victim);
        accountManager.deposit(victim, address(fot), 100 ether);
        // attacker withdraws its full credit: part of it is the victim's tokens
        vm.prank(attacker);
        accountManager.withdraw(attacker, address(fot), 100 ether);
        assertEq(fot.balanceOf(address(accountManager)), 98 ether);
        assertEq(accountManager.getAccountBalance(victim, address(fot)), 100 ether);
        vm.prank(victim);
        vm.expectRevert(); // TransferFailed: AM holds 98 for a 100 claim
        accountManager.withdraw(victim, address(fot), 100 ether);
        emit log_named_uint("AM shortfall vs claims (wei)", 100 ether - fot.balanceOf(address(accountManager)));
        // harm in numbers: the attacker delivered 99 but the AM paid it 100 out of the shared pool, so 1 ether of the
        // victim's delivered tokens left with the attacker
        uint256 attackerDelivered = 99 ether;
        uint256 victimDelivered = 99 ether;
        uint256 paidToAttacker = 100 ether;
        assertEq(paidToAttacker - attackerDelivered, 1 ether, "attacker withdrew 1 ether more than it delivered");
        uint256 amHeld = fot.balanceOf(address(accountManager));
        assertEq(victimDelivered - amHeld, 1 ether, "victim: 1 ether of its 99 delivered tokens is gone (1.0101%)");
        assertEq(attackerDelivered + victimDelivered - paidToAttacker, amHeld, "victim's loss = attacker's excess");
        // the victim can take out only what is left (98), not the 99 it delivered
        vm.prank(victim);
        vm.expectRevert();
        accountManager.withdraw(victim, address(fot), amHeld + 1);
        vm.prank(victim);
        accountManager.withdraw(victim, address(fot), amHeld);
        assertEq(fot.balanceOf(address(accountManager)), 0, "pool drained; victim's 2 ether remaining credit is unbacked");
        assertEq(accountManager.getAccountBalance(victim, address(fot)), 2 ether, "victim keeps an unbacked 2 ether claim");
    }

    // ------------------------------------------------------------------ K-S12
    function test_PKS12_adminBitSurvivesRoleDisapproval() external {
        address owner_ = makeAddr("owner");
        address op = makeAddr("operator");
        _fund(owner_, address(tokenA), 10 ether);
        uint256 ADMIN = 1 << 0;
        uint256 SPOT_WITHDRAW = 1 << 4;
        vm.prank(owner_);
        accountManager.approveOperator(op, ADMIN | SPOT_WITHDRAW);
        vm.prank(owner_);
        accountManager.disapproveOperator(op, SPOT_WITHDRAW);
        assertEq(accountManager.getOperatorRoleApprovals(owner_, op), ADMIN);
        // operator still withdraws for the account although SPOT_WITHDRAW was revoked
        vm.prank(op);
        accountManager.withdraw(owner_, address(tokenA), 1 ether);
        assertEq(accountManager.getAccountBalance(owner_, address(tokenA)), 9 ether);
        // harm in numbers: none shown. The revoked-role withdrawal pays the owner's own wallet; the operator gets 0
        assertEq(tokenA.balanceOf(owner_), 1 ether, "the 1 ether went to the owner's own wallet");
        assertEq(tokenA.balanceOf(op), 0, "operator received nothing");
    }

    // ------------------------------------------------------------------ K-S13
    function test_PKS13_tierTwoPaysZeroFee() external {
        // no admin needed for the read: tier TWO resolves to 0 in the deployment that packs two rates
        assertEq(accountManager.getSpotTakerFeeRateForTier(FeeTiers.TWO), 0);
        assertEq(accountManager.getSpotMakerFeeRateForTier(FeeTiers.TWO), 0);
        assertGt(accountManager.getSpotTakerFeeRateForTier(FeeTiers.ONE), 0);
        // trading effect needs the trusted FEE_TIER_SETTER (owner in this setup)
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        address taker = users[1];
        _fund(maker, address(baseToken), 1 ether);
        _fund(taker, address(quoteToken), 10 ether);
        address[] memory a = new address[](1);
        a[0] = taker;
        FeeTiers[] memory t = new FeeTiers[](1);
        t[0] = FeeTiers.TWO;
        clobManager.setAccountFeeTiers(a, t);
        _limit(c, maker, Side.SELL, 1 ether, 1 ether, ICLOB.LimitOrderType.POST_ONLY, 0);
        ICLOB.PostFillOrderResult memory r = _fill(c, taker, Side.BUY, 1 ether, 1 ether, true);
        assertEq(r.takerFee, 0, "tier TWO taker pays 0 fee");
        // harm in numbers: the same 1-base fill by a default-tier (ZERO) taker, computed in the test
        address control = users[2];
        _fund(maker, address(baseToken), 1 ether);
        _fund(control, address(quoteToken), 10 ether);
        _limit(c, maker, Side.SELL, 1 ether, 1 ether, ICLOB.LimitOrderType.POST_ONLY, 0);
        ICLOB.PostFillOrderResult memory rc = _fill(c, control, Side.BUY, 1 ether, 1 ether, true);
        assertGt(rc.takerFee, 0, "control taker at tier ZERO pays a fee");
        emit log_named_uint("taker fee forgone per 1-base fill (base wei)", rc.takerFee - r.takerFee);
        emit log_named_uint("tier ZERO taker rate (raw)", accountManager.getSpotTakerFeeRateForTier(FeeTiers.ZERO));
        assertEq(rc.takerFee, 0.0005 ether, "forgone fee = 0.05% of the 1-base fill");
        assertEq(rc.takerFee - r.takerFee, rc.takerFee, "protocol forgoes the whole taker fee on tier TWO");
    }

    // ------------------------------------------------------------------ K-S15
    function test_PKS15_getNextBiggestAtMaxReturnsMax() external {
        ICLOB c = ICLOB(address(clob));
        address maker = users[0];
        _fund(maker, address(baseToken), 1 ether);
        _limit(c, maker, Side.SELL, 1 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        _limit(c, maker, Side.SELL, 2 ether, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(c.getNextBiggestPrice(2 ether, Side.SELL), type(uint256).max, "returns MAX, natspec says MIN");
        assertEq(c.getNextSmallestPrice(1 ether, Side.SELL), 0, "returns MIN, natspec says MAX");
        // harm in numbers: none in amounts (documentation mismatch in a view; no balance moves)
    }

    // ------------------------------------------------------------------ K-S16
    function test_PKS16_postAtExistingLevelOnFullBookEvicts() external {
        ICLOB c = ICLOB(address(clob));
        address mm = users[0];
        address worst = users[1];
        address newcomer = makeAddr("newcomer");
        _fullBidBook(mm, worst);
        _fund(newcomer, address(quoteToken), 10 ether);
        uint256 numBefore = c.getNumBids();
        uint256 worstBal = accountManager.getAccountBalance(worst, address(quoteToken));
        // join an EXISTING level (500 ticks): no new level is needed
        _limit(c, newcomer, Side.BUY, 500 * TICK, MINAMT, ICLOB.LimitOrderType.POST_ONLY, 0);
        assertEq(c.getLimit(500 * TICK, Side.BUY).numOrders, 2);
        assertEq(c.getLimit(TICK, Side.BUY).numOrders, 0, "worst maker evicted");
        assertEq(_countBidLevels(c), 999, "book now has 999 levels: eviction was unnecessary");
        assertEq(c.getNumBids(), numBefore, "one in, one out");
        assertEq(accountManager.getAccountBalance(worst, address(quoteToken)) - worstBal, MINAMT * TICK / 1 ether);
        // harm in numbers: none in amounts (availability only). The evicted maker is refunded its full lock
        assertEq(accountManager.getAccountBalance(worst, address(quoteToken)), 10 ether, "worst maker made whole: 10 of 10");
    }
}
