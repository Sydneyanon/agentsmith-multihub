// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Strengthening batch M1. Real protocol contracts from CLOBTestBase (AccountManager, CLOBManager, CLOB beacon proxy).
// Only ERC20 harness tokens are test doubles. No vm.store, no admin calls after setUp unless noted.
// Helper contracts below are ordinary user contracts (or a generic batcher standing in for an ERC-4337
// bundler / EntryPoint, which is not a protocol contract).

import {CLOBTestBase} from "test/clob/utils/CLOBTestBase.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {BookLib, Limit} from "contracts/clob/types/Book.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";

// Ordinary taker contract: N one-wei sell fills against the best bid, all inside ONE transaction.
contract DustTakerM1 {
    function run(CLOB clob, AccountManager am, ERC20Harness base, uint256 n, uint256 price) external {
        base.approve(address(am), n);
        am.deposit(address(this), address(base), n);
        for (uint256 i; i < n; i++) {
            clob.postFillOrder(
                address(this),
                ICLOB.PostFillOrderArgs({
                    amount: 1,
                    priceLimit: price,
                    side: Side.SELL,
                    amountIsBase: true,
                    fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
                })
            );
        }
    }
}

// A smart-account user: places `n` min-size asks for itself in the call it receives.
contract SmartAccountM1 {
    CLOB clob;
    AccountManager am;
    ERC20Harness base;

    constructor(CLOB c, AccountManager a, ERC20Harness b) {
        clob = c;
        am = a;
        base = b;
    }

    function op(uint256 n, uint256 price) external {
        base.approve(address(am), 0.005 ether * n);
        am.deposit(address(this), address(base), 0.005 ether * n);
        for (uint256 i; i < n; i++) {
            clob.postLimitOrder(
                address(this),
                ICLOB.PostLimitOrderArgs({
                    amountInBase: 0.005 ether,
                    price: price + i * 0.0001 ether,
                    cancelTimestamp: 0,
                    side: Side.SELL,
                    clientOrderId: 0,
                    limitOrderType: ICLOB.LimitOrderType.POST_ONLY
                })
            );
        }
    }
}

// Generic bundler (stands in for an ERC-4337 EntryPoint, out of scope): executes several users' operations in one
// transaction and records per-op success, as an EntryPoint does.
contract BundlerM1 {
    struct UserOp {
        SmartAccountM1 account;
        uint256 n;
        uint256 price;
    }

    function handleOps(UserOp[] calldata ops) external returns (bool[] memory ok) {
        ok = new bool[](ops.length);
        for (uint256 i; i < ops.length; i++) {
            try ops[i].account.op(ops[i].n, ops[i].price) {
                ok[i] = true;
            } catch {}
        }
    }
}

contract StrengthenM1 is CLOBTestBase {
    address attacker = makeAddr("attackerM1");
    address honest = makeAddr("honestM1");
    address victim = makeAddr("victimM1");

    function _fund(address user, address token, uint256 amount) internal {
        ERC20Harness(token).mint(user, amount);
        vm.startPrank(user);
        ERC20Harness(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _limit(address user, Side side, uint256 amount, uint256 price) internal returns (uint256) {
        vm.prank(user);
        return clob.postLimitOrder(
            user,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amount,
                price: price,
                cancelTimestamp: 0,
                side: side,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        ).orderId;
    }

    function _fillArgs(uint256 amount, uint256 priceLimit, Side side, bool isBase, ICLOB.FillOrderType t)
        internal
        pure
        returns (ICLOB.PostFillOrderArgs memory)
    {
        return ICLOB.PostFillOrderArgs({
            amount: amount, priceLimit: priceLimit, side: side, amountIsBase: isBase, fillOrderType: t
        });
    }

    // =============================================================================================
    // N-D-15 (re-opened note): "sum of per-fill floors plus remainder floor never exceeds the posted
    // floor, so quote OI cannot underflow". Adversarial fractions (price 1.9999, 1-wei fills), then
    // an amend of amount, an amend of price and a cancel: every OI subtraction must succeed.
    // =============================================================================================
    function test_RM1_ND15_quoteOiNeverUnderflows() public {
        uint256 price = 1.9999 ether;
        uint256 amt = 1 ether + 7;
        uint256 posted = amt * price / 1 ether;
        _fund(victim, address(quoteToken), 10 ether);
        uint256 id = _limit(victim, Side.BUY, amt, price);
        (uint256 oi0,) = clob.getOpenInterest();
        assertEq(oi0, posted);

        _fund(honest, address(baseToken), 1 ether);
        uint256 paid;
        for (uint256 i; i < 25; i++) {
            vm.prank(honest);
            ICLOB.PostFillOrderResult memory r =
                clob.postFillOrder(honest, _fillArgs(1, price, Side.SELL, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL));
            paid += uint256(r.quoteTokenAmountTraded);
        }
        uint256 rem = clob.getOrder(id).amount;
        assertEq(rem, amt - 25);
        (uint256 oi1,) = clob.getOpenInterest();
        assertEq(oi1, posted - paid, "OI tracks posted - per-fill floors");
        assertGe(oi1, rem * price / 1 ether, "OI >= floor(remaining*price): remainder subtraction is safe");

        // amend amount (same price), amend price, then cancel: no underflow anywhere
        vm.prank(victim);
        clob.amend(
            victim,
            ICLOB.AmendArgs({
                orderId: id,
                amountInBase: rem - 3,
                price: price,
                cancelTimestamp: 0,
                side: Side.BUY,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        vm.prank(victim);
        clob.amend(
            victim,
            ICLOB.AmendArgs({
                orderId: id,
                amountInBase: rem - 3,
                price: 1.5001 ether,
                cancelTimestamp: 0,
                side: Side.BUY,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        );
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(victim);
        clob.cancel(victim, ICLOB.CancelArgs(ids));
        (uint256 oiEnd,) = clob.getOpenInterest();
        emit log_named_uint("quote OI left with an empty bid book", oiEnd);
        assertEq(clob.getNumBids(), 0);
        // the oddity does not replay (no underflow); OI keeps a positive residue = sum of per-fill floor losses
        assertGt(oiEnd, 0, "positive residue (A-S03 drift), never negative");
        assertLe(oiEnd, 25, "residue <= 1 wei per 1-wei fill (25 fills): 24 observed");
    }

    // =============================================================================================
    // A-01 strengthen: victim maker loses a fill because of the `size()==max` eviction when the
    // attacker joins an EXISTING level (no slot needed), and the eviction is repeatable.
    // =============================================================================================
    function test_RM1_A01_victimEvictedForNothingLosesFill() public {
        uint256 maxLevels = clob.maxNumLimitsPerSide(); // 1000
        uint256 amt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE;
        address mm = users[0];
        _fund(mm, address(baseToken), amt * (maxLevels - 1));
        for (uint256 i; i < maxLevels - 1; i++) {
            _limit(mm, Side.SELL, amt, 2 ether + i * TICK_SIZE);
        }
        uint256 worst = 2 ether + (maxLevels - 1) * TICK_SIZE;
        _fund(victim, address(baseToken), amt);
        uint256 vId = _limit(victim, Side.SELL, amt, worst); // book now exactly at the cap
        uint256 totalBook = amt * maxLevels;

        _fund(honest, address(quoteToken), 100 ether);
        _fund(attacker, address(baseToken), amt * 3);

        // ---- control: no attacker, a taker buys the whole book up to `worst`
        uint256 snap = vm.snapshotState();
        vm.prank(honest);
        uint256 g0 = gasleft();
        clob.postFillOrder(honest, _fillArgs(totalBook, worst, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL));
        uint256 sweepGas = g0 - gasleft();
        uint256 victimQuoteControl = accountManager.getAccountBalance(victim, address(quoteToken));
        emit log_named_uint("gas to sweep 1000 levels", sweepGas);
        emit log_named_uint("control: victim quote received", victimQuoteControl);
        assertGt(victimQuoteControl, 0, "control: victim's ask at `worst` is filled");
        vm.revertToState(snap);

        // ---- attack: attacker joins the EXISTING best level 2 ether (no new level needed)
        _limit(attacker, Side.SELL, amt, 2 ether);
        assertEq(clob.getOrder(vId).owner, address(0), "victim evicted although level count would not grow");
        assertEq(accountManager.getAccountBalance(victim, address(baseToken)), amt, "victim refunded base");
        vm.prank(honest);
        clob.postFillOrder(honest, _fillArgs(totalBook, worst, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL));
        uint256 victimQuoteAttack = accountManager.getAccountBalance(victim, address(quoteToken));
        emit log_named_uint("attack: victim quote received", victimQuoteAttack);
        assertEq(victimQuoteAttack, 0, "victim gets no fill");
        assertEq(victimQuoteControl, amt * worst / 1 ether - amt * worst / 1 ether * MAKER_FEE_RATE_BASE / 1e7);
        // the attacker's order took the victim's place in the sweep (attacker sells at 2 ether, no loss)
        assertGt(accountManager.getAccountBalance(attacker, address(quoteToken)), 0, "attacker filled instead");
    }

    // Repeatability: each time the victim reposts at the worst level, one attacker post at an existing level evicts it.
    function test_RM1_A01_evictionRepeatable() public {
        uint256 maxLevels = clob.maxNumLimitsPerSide();
        uint256 amt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE;
        address mm = users[0];
        _fund(mm, address(baseToken), amt * (maxLevels - 1));
        for (uint256 i; i < maxLevels - 1; i++) {
            _limit(mm, Side.SELL, amt, 2 ether + i * TICK_SIZE);
        }
        uint256 worst = 2 ether + (maxLevels - 1) * TICK_SIZE;
        _fund(victim, address(baseToken), amt);
        _fund(attacker, address(baseToken), amt * 3);
        for (uint256 r; r < 3; r++) {
            uint256 vId = _limit(victim, Side.SELL, amt, worst);
            _limit(attacker, Side.SELL, amt, 2 ether);
            assertEq(clob.getOrder(vId).owner, address(0), "victim evicted again");
        }
        assertEq(accountManager.getAccountBalance(victim, address(baseToken)), amt, "victim made whole each time (0 token loss)");
    }

    // =============================================================================================
    // A-S03 strengthen: maximise dust stranded in ONE transaction (helper contract, N 1-wei fills).
    // =============================================================================================
    function test_RM1_AS03_dustPerTxBounded() public {
        uint256 price = 1.9999 ether;
        uint256 amt = 1 ether;
        uint256 posted = amt * price / 1 ether;
        _fund(victim, address(quoteToken), posted);
        uint256 id = _limit(victim, Side.BUY, amt, price);
        DustTakerM1 t = new DustTakerM1();
        uint256 n = 200;
        baseToken.mint(address(t), n);
        uint256 amBefore = quoteToken.balanceOf(address(accountManager));
        uint256 g0 = gasleft();
        t.run(clob, accountManager, baseToken, n, price);
        uint256 gasUsed = g0 - gasleft();
        uint256 takerQuote = accountManager.getAccountBalance(address(t), address(quoteToken));
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(victim);
        (uint256 refunded,) = clob.cancel(victim, ICLOB.CancelArgs(ids));
        uint256 stranded = posted - takerQuote - refunded;
        emit log_named_uint("fills in one tx", n);
        emit log_named_uint("gas used by the tx", gasUsed);
        emit log_named_uint("quote wei stranded", stranded);
        emit log_named_uint("stranded per 30M gas", stranded * 30_000_000 / gasUsed);
        assertEq(stranded, n, "1 quote wei stranded per fill");
        // nothing reverts: victim withdraws everything it owns, AM keeps exactly the n-wei surplus
        uint256 vBal = accountManager.getAccountBalance(victim, address(quoteToken));
        vm.prank(victim);
        accountManager.withdraw(victim, address(quoteToken), vBal);
        vm.prank(address(t));
        accountManager.withdraw(address(t), address(quoteToken), takerQuote);
        assertEq(quoteToken.balanceOf(address(accountManager)) - (amBefore - posted), n, "AM surplus = n wei, no shortfall");
        assertLt(stranded * 30_000_000 / gasUsed, 1e6, "< 1e6 wei per 30M-gas block of fills");
    }

    // =============================================================================================
    // A-S04 strengthen: a third party's operation in the same bundle denies an honest user.
    // =============================================================================================
    function test_RM1_AS04_bundledThirdPartyDenied() public {
        SmartAccountM1 mmAcct = new SmartAccountM1(clob, accountManager, baseToken); // exempt market maker
        SmartAccountM1 griefer = new SmartAccountM1(clob, accountManager, baseToken); // NOT exempt
        SmartAccountM1 user = new SmartAccountM1(clob, accountManager, baseToken); // NOT exempt
        _setMaxLimitWhitelist(address(mmAcct), true);
        baseToken.mint(address(mmAcct), 10 ether);
        baseToken.mint(address(griefer), 10 ether);
        baseToken.mint(address(user), 10 ether);
        BundlerM1 b = new BundlerM1();

        // bundle 1: exempt MM op (5 limits) then the honest user's op (1 limit)
        BundlerM1.UserOp[] memory ops = new BundlerM1.UserOp[](2);
        ops[0] = BundlerM1.UserOp(mmAcct, 5, 3 ether);
        ops[1] = BundlerM1.UserOp(user, 1, 4 ether);
        bool[] memory ok = b.handleOps(ops);
        assertTrue(ok[0]);
        assertFalse(ok[1], "honest user's single limit refused because of the MM's op");

        // bundles 2-4: a NON-exempt third party placing just maxLimitsPerTx (2) blocks the user again, every bundle
        uint256 denied;
        for (uint256 r; r < 3; r++) {
            ops[0] = BundlerM1.UserOp(griefer, 2, 5 ether + r * 0.01 ether);
            ops[1] = BundlerM1.UserOp(user, 1, 6 ether + r * 0.01 ether);
            ok = b.handleOps(ops);
            assertTrue(ok[0]);
            if (!ok[1]) denied++;
        }
        assertEq(denied, 3, "honest user denied in 3/3 bundles");
        assertEq(clob.getNumAsks(), 5 + 6, "only MM and griefer orders on book");

        // control: user alone in a bundle succeeds
        ops = new BundlerM1.UserOp[](1);
        ops[0] = BundlerM1.UserOp(user, 1, 7 ether);
        ok = b.handleOps(ops);
        assertTrue(ok[0], "control: user's op succeeds when not sharing the tx");
    }

    // =============================================================================================
    // A-S05 strengthen: can a non-exempt account alone reach 256 counted placements? No.
    // =============================================================================================
    function test_RM1_AS05_nonExemptCannotReachWrap() public {
        SmartAccountM1 a = new SmartAccountM1(clob, accountManager, baseToken);
        baseToken.mint(address(a), 10 ether);
        // max is 2: the 3rd placement in one tx reverts, counter stops at 2 (< 256)
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        a.op(3, 3 ether);
        // two non-exempt accounts batched: still stops at 2 in total
        SmartAccountM1 c = new SmartAccountM1(clob, accountManager, baseToken);
        baseToken.mint(address(c), 10 ether);
        BundlerM1 b = new BundlerM1();
        BundlerM1.UserOp[] memory ops = new BundlerM1.UserOp[](3);
        ops[0] = BundlerM1.UserOp(a, 2, 3 ether);
        ops[1] = BundlerM1.UserOp(c, 1, 4 ether);
        ops[2] = BundlerM1.UserOp(c, 1, 5 ether);
        bool[] memory ok = b.handleOps(ops);
        assertTrue(ok[0]);
        assertFalse(ok[1]);
        assertFalse(ok[2]);
        assertEq(clob.getNumAsks(), 2, "counter capped at maxLimitsPerTx=2 without an exempt caller");
        // amend does not increment the counter (publicly known, out of scope) and does not create orders
    }

    // =============================================================================================
    // A-S12 strengthen: an ADMIN-only operator moves value to ITSELF (via the trading power ADMIN includes).
    // =============================================================================================
    function test_RM1_AS12_adminOperatorExtractsToItself() public {
        address op = makeAddr("opM1");
        _fund(honest, address(quoteToken), 10 ether);
        vm.prank(honest);
        accountManager.approveOperator(op, 1 << uint8(OperatorRoles.ADMIN)); // only bit 0
        // operator rests its own ask far above market
        _fund(op, address(baseToken), MIN_LIMIT_ORDER_AMOUNT_IN_BASE);
        _limit(op, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 1000 ether);
        uint256 opQuoteBefore = accountManager.getAccountBalance(op, address(quoteToken));
        // and buys it with the account's money
        vm.prank(op);
        clob.postFillOrder(
            honest, _fillArgs(MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 1000 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
        );
        uint256 gained = accountManager.getAccountBalance(op, address(quoteToken)) - opQuoteBefore;
        emit log_named_uint("operator quote gained", gained);
        assertEq(10 ether - accountManager.getAccountBalance(honest, address(quoteToken)), 5 ether, "account paid 5 ether");
        assertEq(gained, 5 ether - 5 ether * MAKER_FEE_RATE_BASE / 1e7, "operator gains 5 ether less maker fee");
        // the operator could withdraw it to itself
        vm.prank(op);
        accountManager.withdraw(op, address(quoteToken), gained);
        assertEq(quoteToken.balanceOf(op), gained);
    }

    // Control: the same extraction with a CLOB_FILL-only operator (no ADMIN, no SPOT_WITHDRAW): ADMIN is not needed.
    function test_RM1_AS12_control_clobFillOnlySameExtraction() public {
        address op = makeAddr("opM1b");
        _fund(honest, address(quoteToken), 10 ether);
        vm.prank(honest);
        accountManager.approveOperator(op, 1 << uint8(OperatorRoles.CLOB_FILL));
        _fund(op, address(baseToken), MIN_LIMIT_ORDER_AMOUNT_IN_BASE);
        _limit(op, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 1000 ether);
        vm.prank(op);
        clob.postFillOrder(
            honest, _fillArgs(MIN_LIMIT_ORDER_AMOUNT_IN_BASE, 1000 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
        );
        assertEq(10 ether - accountManager.getAccountBalance(honest, address(quoteToken)), 5 ether, "same 5 ether with CLOB_FILL only");
    }

    // =============================================================================================
    // A-S13 strengthen: a zero-role or address(0) approval gives nobody any power over the account.
    // =============================================================================================
    function test_RM1_AS13_zeroApprovalsGrantNothing() public {
        address third = makeAddr("thirdM1");
        _fund(honest, address(quoteToken), 1 ether);
        vm.startPrank(honest);
        accountManager.approveOperator(third, 0);
        accountManager.approveOperator(address(0), type(uint256).max);
        vm.stopPrank();
        assertEq(accountManager.getOperatorRoleApprovals(honest, third), 0, "zero-role approval stores 0");
        vm.prank(third);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        accountManager.withdraw(honest, address(quoteToken), 1);
        vm.prank(third);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        clob.postFillOrder(honest, _fillArgs(1, 1 ether, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL));
        // address(0) can never be msg.sender, so an all-roles approval to it is unusable
        assertEq(accountManager.getAccountBalance(honest, address(quoteToken)), 1 ether, "balance untouched");
    }

    // =============================================================================================
    // A-S15 strengthen: can a third party make a victim's cancel list contain a foreign live id?
    // =============================================================================================
    function test_RM1_AS15_thirdPartyCannotTakeVictimIds() public {
        _fund(victim, address(baseToken), 1 ether);
        _fund(attacker, address(baseToken), 1 ether);
        _fund(honest, address(quoteToken), 10 ether);
        // victim: one counter id and one client id
        uint256 idCounter = _limit(victim, Side.SELL, 0.1 ether, 2 ether);
        vm.prank(victim);
        uint256 idClient = clob.postLimitOrder(
            victim,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 0.1 ether, price: 2.1 ether, cancelTimestamp: 0, side: Side.SELL,
                clientOrderId: 42, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        ).orderId;
        // both victim orders get filled (removed) before the victim's cancel lands
        vm.prank(honest);
        clob.postFillOrder(honest, _fillArgs(0.2 ether, 2.1 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL));
        // attacker re-uses the same client id and posts more counter orders
        vm.prank(attacker);
        uint256 aClient = clob.postLimitOrder(
            attacker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 0.1 ether, price: 2 ether, cancelTimestamp: 0, side: Side.SELL,
                clientOrderId: 42, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        ).orderId;
        uint256 aCounter = _limit(attacker, Side.SELL, 0.1 ether, 2 ether);
        assertTrue(aClient != idClient && aClient != idCounter, "client ids are namespaced by owner");
        assertTrue(aCounter != idCounter && aCounter != idClient, "counter ids never reused");
        assertEq(clob.getOrder(idCounter).owner, address(0));
        assertEq(clob.getOrder(idClient).owner, address(0));
        // victim's stale batch does not revert: both ids are skipped
        uint256[] memory ids = new uint256[](2);
        ids[0] = idCounter;
        ids[1] = idClient;
        vm.prank(victim);
        (uint256 q, uint256 bse) = clob.cancel(victim, ICLOB.CancelArgs(ids));
        assertEq(q + bse, 0, "stale ids skipped, no revert");
    }
}
