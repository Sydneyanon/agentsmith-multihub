// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./PBase.sol";
import {OperatorRoles, Operator} from "contracts/utils/Operator.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {BookLib} from "contracts/clob/types/Book.sol";
import {OrderLib} from "contracts/clob/types/Order.sol";
import {ICLOBManager} from "contracts/clob/ICLOBManager.sol";

/// non-exempt user contract: places n limits then amends m of them to new prices, all in one tx
contract TxUser {
    CLOB public c;
    constructor(CLOB c_) { c = c_; }
    function placeAndAmend(uint256 n, uint256 m, uint256 extra) external returns (uint256 amended) {
        uint256[] memory ids = new uint256[](n);
        for (uint256 i; i < n; i++) {
            ids[i] = c.postLimitOrder(address(this), ICLOB.PostLimitOrderArgs({amountInBase: 0.005 ether,
                price: 1 ether + i * 0.0001 ether, cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED})).orderId;
        }
        for (uint256 j; j < m; j++) {
            c.amend(address(this), ICLOB.AmendArgs({orderId: ids[j], amountInBase: 0.005 ether,
                price: 5 ether + j * 0.0001 ether, cancelTimestamp: 0, side: Side.SELL,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY}));
            amended++;
        }
        if (extra > 0) {
            c.postLimitOrder(address(this), ICLOB.PostLimitOrderArgs({amountInBase: 0.005 ether, price: 9 ether,
                cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED}));
        }
    }
}

contract P_Promises is PBase {
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address op = makeAddr("op");

    function setUp() public { _deploy(1000); }

    // README CLOB Fill Rounding: amounts rounded down to lot; user not charged for dust
    function test_PR01_PR03_fillRoundsDownToLot_notChargedForDust() public {
        CLOB lc = CLOB(_market(address(base), address(new ERC20Harness("Q2", "Q2")), 0.001 ether));
        ERC20Harness q2 = ERC20Harness(lc.getQuoteToken());
        _fund(alice, base, 10 ether);
        _limit(lc, alice, Side.SELL, 2 ether, 10 ether);
        _fund(bob, q2, 10 ether);
        uint256 q0 = _bal(bob, q2);
        ICLOB.PostFillOrderResult memory r = _fill(lc, bob, Side.BUY, 2 ether, 1.0005 ether, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(uint256(r.baseTokenAmountTraded), 1 ether);
        assertEq(q0 - _bal(bob, q2), 2 ether, "charged only for the filled lots");
        // quote-denominated FOK with dust: no revert (matchedAmount consumes the remainder)
        r = _fill(lc, bob, Side.BUY, 2 ether, 2.0013 ether, false, ICLOB.FillOrderType.FILL_OR_KILL);
        assertEq(uint256(r.baseTokenAmountTraded), 1 ether);
    }

    // README "Neither party ... should end up with more tokens than either had available to match" (fuzz)
    function test_PR05_noPartyGetsMore(uint256 amt, uint256 pTicks, uint256 x, bool isBase) public {
        amt = bound(amt, MIN_AMT, 1000 ether);
        pTicks = bound(pTicks, 1, 1e6);
        uint256 p = pTicks * TICK;
        _fund(alice, base, amt);
        _limit(clob, alice, Side.SELL, p, amt);
        uint256 qNeed = amt * p / 1e18 + 1;
        x = bound(x, 1, isBase ? amt : qNeed);
        _fund(bob, quote, qNeed);
        uint256 bq0 = _bal(bob, quote);
        try this.fillExt(bob, p, x, isBase) returns (ICLOB.PostFillOrderResult memory r) {
            uint256 baseIn = uint256(r.baseTokenAmountTraded);
            uint256 quoteOut = uint256(-r.quoteTokenAmountTraded);
            assertLe(baseIn, amt);
            assertEq(bq0 - _bal(bob, quote), quoteOut);
            assertEq(quoteOut, baseIn * p / 1e18, "price*base rounded down");
            if (!isBase) assertLe(quoteOut, x);
            // alice received exactly what bob paid less maker fee
            uint256 mf = quoteOut * 3000 / 1e7;
            assertEq(_bal(alice, quote), quoteOut - mf);
        } catch (bytes memory e) {
            assertEq(bytes4(e), CLOB.ZeroCostTrade.selector);
        }
    }
    function fillExt(address who, uint256 p, uint256 x, bool isBase) external returns (ICLOB.PostFillOrderResult memory) {
        return _fill(clob, who, Side.BUY, p, x, isBase, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
    }

    // README max limits per tx for non-whitelisted callers (holds) + known amend gap (README known issue)
    function test_PR06_maxLimitsPerTx_enforced_and_known_amend_gap() public {
        TxUser u = new TxUser(clob);
        _fund(address(u), base, 100 ether);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        u.placeAndAmend(21, 0, 0);
        // known issue (README): amend() moves orders to new prices without counting them
        TxUser u2 = new TxUser(clob);
        _fund(address(u2), base, 100 ether);
        assertEq(u2.placeAndAmend(20, 20, 0), 20);
        // and the counter is still at max afterwards
        TxUser u3 = new TxUser(clob);
        _fund(address(u3), base, 100 ether);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        u3.placeAndAmend(20, 1, 1);
    }

    // README access control: only the account, or an operator approved for the needed role
    function test_PR09_accessControl() public {
        _fund(alice, base, 1 ether);
        _fund(alice, quote, 1 ether);
        vm.prank(alice);
        am.approveOperator(op, 1 << uint8(OperatorRoles.CLOB_FILL));
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether,
            cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(op);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        clob.postLimitOrder(alice, a);
        vm.prank(op);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        am.withdraw(alice, address(base), 1);
        // a stranger cannot cancel alice's order through the router either (router passes msg.sender)
        ICLOB.PostLimitOrderResult memory r = _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        uint256[] memory ids = new uint256[](1); ids[0] = r.orderId;
        vm.prank(bob);
        vm.expectRevert(CLOB.CancelUnauthorized.selector);
        router.clobCancel(ICLOB(address(clob)), ICLOB.CancelArgs(ids));
        // amend by non-owner account
        vm.prank(bob);
        vm.expectRevert(CLOB.AmendUnauthorized.selector);
        clob.amend(bob, ICLOB.AmendArgs({orderId: r.orderId, amountInBase: MIN_AMT, price: 2 ether, cancelTimestamp: 0,
            side: Side.SELL, limitOrderType: ICLOB.LimitOrderType.POST_ONLY}));
        // ADMIN operator bit grants every role (design: OperatorRoles.ADMIN)
        vm.prank(alice);
        am.approveOperator(bob, 1);
        vm.prank(bob);
        am.withdraw(alice, address(base), 1);
    }

    // README roles: only role holders / owner can admin; FEE_COLLECTOR collects
    function test_PR10_PR11_roles() public {
        ICLOB[] memory cs = new ICLOB[](1); cs[0] = ICLOB(address(clob));
        uint256[] memory v = new uint256[](1); v[0] = 2 * TICK;
        vm.prank(bob);
        vm.expectRevert();
        mgr.setTickSizes(cs, v);
        vm.prank(bob);
        vm.expectRevert();
        am.collectFees(address(quote), bob);
        am.grantRoles(op, 1 << 2);
        vm.prank(op);
        am.collectFees(address(quote), op);
    }

    // natspec setTickSize: new order prices % tick == 0 (incl. amend, Zellic fixed)
    function test_PR13_tickEnforced() public {
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether + 1,
            cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        vm.expectRevert(BookLib.LimitPriceInvalid.selector);
        clob.postLimitOrder(alice, a);
        ICLOB.PostLimitOrderResult memory r = _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        vm.prank(alice);
        vm.expectRevert(BookLib.LimitPriceInvalid.selector);
        clob.amend(alice, ICLOB.AmendArgs({orderId: r.orderId, amountInBase: MIN_AMT, price: 2 ether + 1, cancelTimestamp: 0,
            side: Side.SELL, limitOrderType: ICLOB.LimitOrderType.POST_ONLY}));
    }

    // natspec setLotSizeInBase: orders must be multiples of lot size (holds); 0 branch see P-S02
    function test_PR15_lotMultipleEnforced() public {
        CLOB lc = CLOB(_market(address(base), address(new ERC20Harness("Q3", "Q3")), 0.001 ether));
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT + 1, price: 1 ether,
            cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        vm.expectRevert(BookLib.LotSizeInvalid.selector);
        lc.postLimitOrder(alice, a);
    }

    // ICLOB cancelTimestamp: "after which the order is cancelled. Ignore if 0" + expiry refund without fee
    function test_PR17_PR43_expiryBoundary() public {
        _fund(alice, base, 1 ether);
        uint32 ts = uint32(block.timestamp + 100);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether,
            cancelTimestamp: ts, side: Side.SELL, clientOrderId: 0, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        clob.postLimitOrder(alice, a);
        vm.prank(alice);
        clob.postLimitOrder(alice, a);
        _fund(bob, quote, 1 ether);
        vm.warp(ts); // at the timestamp: still live
        ICLOB.PostFillOrderResult memory r = _fill(clob, bob, Side.BUY, 1 ether, MIN_AMT, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(uint256(r.baseTokenAmountTraded), MIN_AMT);
        vm.warp(ts + 1); // after: removed and refunded in full (no maker fee on refund)
        _limit(clob, alice, Side.SELL, 1.5 ether, MIN_AMT);
        uint256 b0 = _bal(alice, base);
        _fill(clob, bob, Side.BUY, 2 ether, MIN_AMT, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(_bal(alice, base) - b0, MIN_AMT);
    }

    // ICLOB clientOrderId id formula; amountPostedInBase; result "Includes fees"
    function test_PR18_PR19_PR20_ids_results() public {
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether,
            cancelTimestamp: 0, side: Side.SELL, clientOrderId: 42, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        ICLOB.PostLimitOrderResult memory r = clob.postLimitOrder(alice, a);
        assertEq(r.orderId, uint256(bytes32(abi.encodePacked(alice, uint96(42)))));
        assertEq(r.amountPostedInBase, MIN_AMT);
        _fund(bob, quote, 1 ether);
        ICLOB.PostFillOrderResult memory f = _fill(clob, bob, Side.BUY, 1 ether, MIN_AMT, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(uint256(f.baseTokenAmountTraded), MIN_AMT, "gross");
        assertEq(_bal(bob, base), MIN_AMT - f.takerFee);
        // a limit whose remainder < min is not posted, amountPostedInBase = 0, and not charged for it
        _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        _fund(bob, quote, 1 ether);
        ICLOB.PostLimitOrderResult memory r2 = _limit(clob, bob, Side.BUY, 1 ether, MIN_AMT * 2 - 1);
        assertEq(r2.amountPostedInBase, 0);
        assertEq(uint256(-r2.quoteTokenAmountTraded), MIN_AMT);
        assertEq(clob.getNumBids(), 0);
    }

    // RedBlackTree empty-tree returns; getQuote/BaseTokenAmount any price; manager getMarketAddress order-free
    function test_PR22_PR23_PR33_views() public {
        (uint256 bid, uint256 ask) = clob.getTOB();
        assertEq(bid, 0); assertEq(ask, type(uint256).max);
        assertEq(clob.getQuoteTokenAmount(1 ether + 1, 1 ether), 1 ether + 1);
        assertEq(clob.getBaseTokenAmount(2 ether + 1, 2 ether + 1), 1 ether);
        assertEq(mgr.getMarketAddress(address(base), address(quote)), mgr.getMarketAddress(address(quote), address(base)));
    }

    // Book: exemption cached after one factory call
    function test_PR27_exemptCachedOnce() public {
        TxUser u = new TxUser(clob);
        address[] memory acc = new address[](1); bool[] memory t = new bool[](1);
        acc[0] = address(u); t[0] = true;
        mgr.setMaxLimitsExempt(acc, t);
        _fund(address(u), base, 100 ether);
        vm.expectCall(address(mgr), abi.encodeCall(ICLOBManager.getMaxLimitExempt, (address(u))), 1);
        u.placeAndAmend(25, 0, 0);
    }

    // CLOBManager: "Beacon is immutable and itself non upgradeable" -- deployment fact; the beacon used by the
    // contest test suite is an UpgradeableBeacon owned by the deployer.
    function test_PR32_beaconUpgradeableInTestDeploy() public {
        assertEq(beacon.owner(), address(this));
    }

    // Router: deadline and slippage enforced; amount out net of fees
    function test_PR36_PR38_router() public {
        _fund(alice, base, 10 ether);
        _limit(clob, alice, Side.SELL, 1 ether, 10 ether);
        _fund(bob, quote, 2 ether);
        bytes[] memory hops = new bytes[](1);
        hops[0] = bytes.concat(abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(base)})));
        vm.prank(bob);
        vm.expectRevert(GTERouter.DeadlineExceeded.selector);
        router.executeRoute(address(quote), 1 ether, 0, block.timestamp - 1, hops);
        vm.prank(bob);
        vm.expectRevert(GTERouter.SlippageToleranceExceeded.selector);
        router.executeRoute(address(quote), 1 ether, 1 ether, block.timestamp, hops);
        vm.prank(bob);
        (uint256 out,) = router.executeRoute(address(quote), 1 ether, 0.9995 ether, block.timestamp, hops);
        assertEq(out, _bal(bob, base));
    }

    // Operator approve/disapprove bitmask
    function test_PR48_operatorBitmask() public {
        vm.startPrank(alice);
        am.approveOperator(op, 6);
        am.disapproveOperator(op, 2);
        vm.stopPrank();
        assertEq(am.getOperatorRoleApprovals(alice, op), 4);
    }
}
