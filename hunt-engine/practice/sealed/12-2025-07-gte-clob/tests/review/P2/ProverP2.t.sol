// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Prover P2 (batch 2). Real protocol contracts from PoCTestBase/CLOBTestBase. No vm.store.
// B-S01..B-S04 are verbatim replays of reviewer B's tests (test/review/B/ReviewB_CLOB.t.sol).

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {BookLib, CLOBStorageLib} from "contracts/clob/types/Book.sol";
import {PackedFeeRatesLib} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {stdError} from "forge-std/StdError.sol";

contract LimitPlacerP2 {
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

    function placeThenCall(CLOB c, uint256 n, uint256 startPrice, uint256 amount, LimitPlacerP2 other) external {
        this.place(c, n, startPrice, amount);
        other.place(c, 1, startPrice + 1 ether, amount);
    }
}

contract FeeHarnessP2 {
    function getFeeAt(uint16[] memory fees, uint256 i) external pure returns (uint16) {
        return PackedFeeRatesLib.getFeeAt(PackedFeeRatesLib.packFeeRates(fees), i);
    }
}

/// Minimal fee-on-transfer token (1% burnt on transferFrom) with an optional sender hook
/// called before balances move (ERC777-style tokensToSend).
contract FoTToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public feeBps = 100;
    mapping(address => bool) public hooked;

    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function setFee(uint256 b) external { feeBps = b; }
    function setHook(address who, bool on) external { hooked[who] = on; }

    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (hooked[f]) HookUser(f).tokensToSend(to, a);
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        uint256 fee = a * feeBps / 10_000;
        balanceOf[to] += a - fee;
        return true;
    }
}

contract HookUser {
    AccountManager am;
    FoTToken tok;
    uint256 public seenCreditDuringHook;
    uint256 public seenAmHoldingDuringHook;

    constructor(AccountManager a, FoTToken t) { am = a; tok = t; }

    function go(uint256 amt) external {
        tok.approve(address(am), amt);
        am.deposit(address(this), address(tok), amt);
    }

    function tokensToSend(address, uint256) external {
        seenCreditDuringHook = am.getAccountBalance(address(this), address(tok));
        seenAmHoldingDuringHook = tok.balanceOf(address(am));
    }
}

contract ProverP2 is PoCTestBase {
    address attacker = makeAddr("attackerP2");
    address honest = makeAddr("honestP2");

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

    function _fill(address who, uint256 amount, uint256 priceLimit, Side side, ICLOB.FillOrderType t)
        internal
        returns (ICLOB.PostFillOrderResult memory r)
    {
        vm.prank(who);
        r = clob.postFillOrder(
            who,
            ICLOB.PostFillOrderArgs({amount: amount, priceLimit: priceLimit, side: side, amountIsBase: true, fillOrderType: t})
        );
    }

    // A-S15 -------------------------------------------------------------------------------------
    function test_P2_AS15_cancelBatchRevertsOnForeignId() external {
        address a = users[2];
        address b = users[3];
        _fund(a, baseToken, 1 ether);
        _fund(b, baseToken, 1 ether);
        uint256 own = _post(a, Side.SELL, 0.01 ether, 1 ether, 0, ICLOB.LimitOrderType.POST_ONLY).orderId;
        uint256 foreign = _post(b, Side.SELL, 0.01 ether, 1.1 ether, 0, ICLOB.LimitOrderType.POST_ONLY).orderId;
        uint256[] memory ids = new uint256[](2);
        ids[0] = own;
        ids[1] = foreign;
        vm.prank(a);
        vm.expectRevert(CLOB.CancelUnauthorized.selector);
        clob.cancel(a, ICLOB.CancelArgs(ids));
        assertEq(clob.getOrder(own).amount, 0.01 ether, "own order not cancelled either");
        // a filled (null) id, by contrast, is skipped
        ids[1] = 999_999;
        vm.prank(a);
        clob.cancel(a, ICLOB.CancelArgs(ids));
        assertEq(clob.getOrder(own).amount, 0, "own order cancelled when foreign id is absent");
    }

    // A-S16 -------------------------------------------------------------------------------------
    // Two top-level calls by a non-exempt user with maxLimitsPerTx = 1: the second is NOT refused in this
    // toolchain (transient counter cleared between top-level calls). Inside one call it is refused.
    function test_P2_AS16_toolchainClearsTransientBetweenTopLevelCalls() external {
        vm.prank(address(clobManager));
        clob.setMaxLimitsPerTx(1);
        address u = makeAddr("nonExemptP2");
        _fund(u, baseToken, 1 ether);
        uint256 before = clob.getNumAsks();
        _post(u, Side.SELL, 0.01 ether, 2 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        _post(u, Side.SELL, 0.01 ether, 2.1 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        assertEq(clob.getNumAsks(), before + 2, "2nd top-level post not refused");
        LimitPlacerP2 p = new LimitPlacerP2();
        _fund(address(p), baseToken, 1 ether);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        p.place(clob, 2, 3 ether, 0.01 ether);
    }

    // B-S01 (replay of B test_BS_partialFillLeavesOrderBelowMin) ---------------------------------
    function test_P2_BS01_partialFillLeavesOrderBelowMin() external {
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

    // B-S02 (replay of B test_BS_amendIncreaseKeepsPriority) -------------------------------------
    function test_P2_BS02_amendIncreaseKeepsPriority() external {
        address a = users[2];
        address b = users[3];
        _fund(a, baseToken, 10 ether);
        _fund(b, baseToken, 10 ether);
        ICLOB.PostLimitOrderResult memory ra =
            _post(a, Side.SELL, 0.01 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        uint256 bOrderId = _post(b, Side.SELL, 5 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED).orderId;
        vm.prank(a);
        clob.amend(a, ICLOB.AmendArgs(ra.orderId, 5 ether, 1 ether, 0, Side.SELL, ICLOB.LimitOrderType.POST_ONLY));
        assertEq(clob.getLimit(1 ether, Side.SELL).headOrder.unwrap(), ra.orderId, "a still at head after 500x size increase");
        // a taker buying 5 ether now fills a entirely, b gets nothing
        _fund(honest, quoteToken, 10 ether);
        _fill(honest, 5 ether, 1 ether, Side.BUY, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(clob.getOrder(ra.orderId).amount, 0, "amended order filled first");
        assertEq(accountManager.getAccountBalance(b, address(quoteToken)), 0, "earlier 5-ether maker got 0 fill");
        // harm in numbers: a posted 0.01 ether first; b posted 5 ether before a's +4.99 ether increase.
        // Price-time priority: a's original 0.01 fills first, then b's 5 ether ahead of a's increase.
        uint256 bShouldFill = 5 ether - 0.01 ether; // 4.99 ether of the 5 ether taker buy
        uint256 bDidFill = 5 ether - clob.getOrder(bOrderId).amount;
        assertEq(bDidFill, 0, "b filled 0 base");
        assertEq(bShouldFill - bDidFill, 4.99 ether, "b loses 4.99 ether of fill (99.8% of its 5 ether order) to the later size increase");
        assertEq(accountManager.getAccountBalance(a, address(quoteToken)), 5 ether - getMakerFee(a, 5 ether), "a takes the whole 5 ether quote (net of maker fee) that b should have had 4.99 ether of");
        assertEq((bShouldFill - bDidFill) * 1000 / 5 ether, 998, "shortfall = 99.8% of b's resting order");
    }

    // B-S03 (replay of B test_BS_limitCounterSharedAcrossCallers) --------------------------------
    function test_P2_BS03_limitCounterSharedAcrossCallers() external {
        LimitPlacerP2 exempt = new LimitPlacerP2();
        LimitPlacerP2 plain = new LimitPlacerP2();
        _setMaxLimitWhitelist(address(exempt), true);
        _fund(address(exempt), baseToken, 1 ether);
        _fund(address(plain), baseToken, 1 ether);
        plain.place(clob, 1, 2 ether, 0.005 ether);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        exempt.placeThenCall(clob, 3, 3 ether, 0.005 ether, plain);
    }

    // B-S04 (replay of B test_BS_getNextOrdersBidDirection) --------------------------------------
    function test_P2_BS04_getNextOrdersBidDirection() external {
        address a = users[2];
        _fund(a, quoteToken, 10 ether);
        ICLOB.PostLimitOrderResult memory best =
            _post(a, Side.BUY, 0.01 ether, 1 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        _post(a, Side.BUY, 0.01 ether, 0.5 ether, 0, ICLOB.LimitOrderType.GOOD_TILL_CANCELLED);
        Order[] memory os = clob.getNextOrders(best.orderId, 2);
        assertEq(os[0].id.unwrap(), best.orderId);
        assertEq(os[1].id.unwrap(), 0, "second bid level is not returned");
    }

    // B-S06 -------------------------------------------------------------------------------------
    function test_P2_BS06_noManagerPathToSetLotSize() external {
        bytes4[4] memory sels = [
            bytes4(keccak256("setLotSizeInBase(address,uint256)")),
            bytes4(keccak256("setLotSizesInBase(address[],uint256[])")),
            bytes4(keccak256("setLotSizes(address[],uint256[])")),
            bytes4(keccak256("setLotSizeInBase(uint256)"))
        ];
        address[] memory cl = new address[](1);
        cl[0] = address(clob);
        uint256[] memory v = new uint256[](1);
        v[0] = 5;
        for (uint256 i; i < sels.length; i++) {
            (bool ok,) = address(clobManager).call(abi.encodePacked(sels[i], abi.encode(cl, v)));
            assertFalse(ok, "no lot-size setter on manager");
        }
        vm.expectRevert(CLOB.ManagerUnauthorized.selector);
        clob.setLotSizeInBase(5);
        assertEq(clob.getLotSizeInBase(), 1, "lot size unchanged");
    }

    // B-S07 -------------------------------------------------------------------------------------
    function test_P2_BS07_feeOnTransferOverCreditsAndHookSeesCredit() external {
        FoTToken t = new FoTToken();
        address u1 = makeAddr("fot1");
        address u2 = makeAddr("fot2");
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
        assertEq(accountManager.getAccountBalance(u1, address(t)), 100 ether, "credited full 100");
        assertEq(t.balanceOf(address(accountManager)), 198 ether, "AM holds 198 for 200 credited");
        uint256 u1WalletBefore = t.balanceOf(u1); // 0 after depositing all 100
        vm.prank(u1);
        accountManager.withdraw(u1, address(t), 100 ether);
        vm.prank(u2);
        vm.expectRevert();
        accountManager.withdraw(u2, address(t), 100 ether);
        assertEq(t.balanceOf(address(accountManager)), 98 ether, "u2 can only get 98 of 100 credited");
        // harm in numbers: u1 put 99 into the AccountManager but took 100 out (+1 ether paid by u2's backing)
        assertEq(t.balanceOf(u1) - u1WalletBefore, 100 ether, "u1 withdrew 100 although AM received only 99 from u1");
        assertEq(t.balanceOf(u1) - u1WalletBefore - 99 ether, 1 ether, "u1 gains 1 ether over what it actually backed");
        // u2 (the later withdrawer) gets out only what is left: 98 of its 100 credit
        vm.prank(u2);
        accountManager.withdraw(u2, address(t), 98 ether);
        assertEq(t.balanceOf(u2), 98 ether, "u2 recovers only 98 ether of 100 deposited");
        assertEq(100 ether - t.balanceOf(u2), 2 ether, "u2 loses 2 ether = 2% of its 100 ether deposit");
        assertEq(accountManager.getAccountBalance(u2, address(t)), 2 ether, "u2 left with 2 ether of unbacked credit");
        assertEq(t.balanceOf(address(accountManager)), 0, "AM holds 0 to back that 2 ether credit");
        vm.prank(u2);
        vm.expectRevert();
        accountManager.withdraw(u2, address(t), 1);

        // hook token: credit is visible before any token reaches the AccountManager
        FoTToken h = new FoTToken();
        h.setFee(0);
        HookUser hu = new HookUser(accountManager, h);
        h.mint(address(hu), 50 ether);
        h.setHook(address(hu), true);
        hu.go(50 ether);
        assertEq(hu.seenCreditDuringHook(), 50 ether, "credited during hook");
        assertEq(hu.seenAmHoldingDuringHook(), 0, "AM held 0 at that moment");
    }

    // B-S08 -------------------------------------------------------------------------------------
    function test_P2_BS08_bidPartialFillDustAndOiDrift() external {
        address mm = users[0];
        uint256 price = 1.5 ether;
        uint256 amt = 1 ether + 3;
        uint256 posted = amt * price / 1 ether;
        _fund(mm, quoteToken, posted);
        uint256 id = _post(mm, Side.BUY, amt, price, 0, ICLOB.LimitOrderType.POST_ONLY).orderId;
        _fund(honest, baseToken, amt);
        uint256 paidOut;
        for (uint256 i; i < 3; i++) {
            paidOut += uint256(_fill(honest, 1, price, Side.SELL, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL).quoteTokenAmountTraded);
        }
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(mm);
        (uint256 refunded,) = clob.cancel(mm, ICLOB.CancelArgs(ids));
        assertEq(paidOut, 3, "3 x floor(1.5) = 3 paid for 3 wei base");
        assertEq(posted - paidOut - refunded, 1, "1 wei quote stranded in AccountManager");
        (uint256 quoteOi,) = clob.getOpenInterest();
        assertEq(quoteOi, 1, "quote OI 1 with an empty book");
    }

    // B-S09 -------------------------------------------------------------------------------------
    function test_P2_BS09_takerFeeRoundsToZero() external {
        address mm = users[0];
        _fund(mm, baseToken, 1 ether);
        _post(mm, Side.SELL, 1 ether, 1 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        _fund(honest, quoteToken, 1 ether);
        uint256 totalFee;
        uint256 totalBase;
        for (uint256 i; i < 5; i++) {
            ICLOB.PostFillOrderResult memory r = _fill(honest, 1999, 1 ether, Side.BUY, ICLOB.FillOrderType.FILL_OR_KILL);
            totalFee += r.takerFee;
            totalBase += uint256(r.baseTokenAmountTraded);
        }
        assertEq(totalBase, 5 * 1999);
        assertEq(totalFee, 0, "5 fills of 1999 base paid 0 taker fee");
        ICLOB.PostFillOrderResult memory r2 = _fill(honest, 2000, 1 ether, Side.BUY, ICLOB.FillOrderType.FILL_OR_KILL);
        assertEq(r2.takerFee, 1, "control: 2000 base pays 1 wei");
        // harm in numbers: the same 9995 base bought in ONE fill owes floor(9995 * 5000 / 1e7) = 4 base wei
        uint256 owed = uint256(5 * 1999) * 5000 / 10_000_000;
        ICLOB.PostFillOrderResult memory r3 = _fill(honest, 5 * 1999, 1 ether, Side.BUY, ICLOB.FillOrderType.FILL_OR_KILL);
        assertEq(r3.takerFee, owed, "one 9995-base fill pays 4 wei");
        assertEq(owed, 4, "owed fee is 4 base wei");
        assertEq(r3.takerFee - totalFee, 4, "protocol loses 4 base wei by the split into 5 fills (<1 wei per fill)");
    }

    // B-S10 -------------------------------------------------------------------------------------
    function test_P2_BS10_feeIndex15Rejected() external {
        FeeHarnessP2 h = new FeeHarnessP2();
        uint16[] memory fees = new uint16[](16);
        fees[14] = 66;
        fees[15] = 77;
        assertEq(h.getFeeAt(fees, 14), 66);
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        h.getFeeAt(fees, 15);
    }

    // B-S11 -------------------------------------------------------------------------------------
    function test_P2_BS11_extremeAskRevertsMarketBuy() external {
        address mm = users[0];
        _fund(mm, baseToken, 1 ether);
        _post(mm, Side.SELL, 1 ether, 1 ether, 0, ICLOB.LimitOrderType.POST_ONLY);
        uint256 extreme = (type(uint256).max / TICK_SIZE) * TICK_SIZE;
        _fund(attacker, baseToken, MIN_LIMIT_ORDER_AMOUNT_IN_BASE);
        _post(attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, extreme, 0, ICLOB.LimitOrderType.POST_ONLY);
        _fund(honest, quoteToken, 10 ether);
        vm.prank(honest);
        vm.expectRevert(stdError.arithmeticError);
        clob.postFillOrder(
            honest,
            ICLOB.PostFillOrderArgs(2 ether, type(uint256).max, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
        );
        // the 1 ether of honest liquidity at price 1 was not bought
        assertEq(accountManager.getAccountBalance(honest, address(baseToken)), 0);
    }
}
