// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./PBase.sol";
import {Vm} from "forge-std/Vm.sol";
import {PackedFeeRatesLib, PackedFeeRates, FeeTiers} from "contracts/clob/types/FeeData.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {BookLib} from "contracts/clob/types/Book.sol";

/// places n limit asks for itself in one call (one tx for transient storage)
contract Placer {
    CLOB public c;
    constructor(CLOB c_) { c = c_; }
    function place(uint256 n, uint256 price, uint256 amt) external {
        for (uint256 i; i < n; i++) {
            c.postLimitOrder(address(this), ICLOB.PostLimitOrderArgs({
                amountInBase: amt, price: price, cancelTimestamp: 0, side: Side.SELL, clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            }));
        }
    }
}

/// runs two placers inside ONE external call
contract Orchestrator {
    function run(Placer a, uint256 na, Placer b, uint256 nb, uint256 price, uint256 amt) external returns (bool bOk, bytes memory err) {
        a.place(na, price, amt);
        try b.place(nb, price, amt) { bOk = true; } catch (bytes memory e) { err = e; }
    }
}

contract FeeLibHarness {
    function pack(uint16[] memory f) external pure returns (PackedFeeRates) { return PackedFeeRatesLib.packFeeRates(f); }
    function at(PackedFeeRates p, uint256 i) external pure returns (uint16) { return PackedFeeRatesLib.getFeeAt(p, i); }
}

contract P_Seen is PBase {
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address eve = makeAddr("eve");

    function setUp() public { _deploy(1000); }

    // P-S01: RedBlackTree natspec says getNextBiggest returns MIN at the maximum and getNextSmallest returns MAX at
    // the minimum; code returns the opposite.
    function test_S01_treeNatspecSwapped() public {
        _fund(alice, base, 1 ether);
        _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        assertEq(clob.getNextBiggestPrice(1 ether, Side.SELL), type(uint256).max, "doc says MIN");
        assertEq(clob.getNextSmallestPrice(1 ether, Side.SELL), 0, "doc says MAX");
    }

    // P-S02: CLOB.setLotSizeInBase natspec "Setting to 0 disables lot size restrictions": 0 is rejected everywhere
    // and CLOBManager has no function that calls setLotSizeInBase at all (lot size is frozen at creation).
    function test_S02_lotSizeSetterUnreachable_zeroRejected() public {
        vm.expectRevert();
        clob.setLotSizeInBase(0); // only manager
        vm.prank(address(mgr));
        vm.expectRevert(); // NewLotSizeInvalid
        clob.setLotSizeInBase(0);
        SettingsParams memory s = SettingsParams({owner: address(this), maxLimitsPerTx: 20,
            minLimitOrderAmountInBase: MIN_AMT, tickSize: TICK, lotSizeInBase: 0});
        address x = address(new ERC20Harness("x","x"));
        vm.expectRevert(CLOBManager.InvalidSettings.selector);
        mgr.createMarket(x, address(quote), s);
        // no manager selector for setLotSizeInBase
        (bool ok,) = address(mgr).call(abi.encodeWithSignature("setLotSizeInBase(address[],uint256[])", new address[](0), new uint256[](0)));
        assertFalse(ok);
    }

    // P-S03: getNextOrders walks bids toward HIGHER prices (getNextBiggestPrice for both sides) while
    // getOrdersPaginated walks bids downward from TOB.
    function test_S03_getNextOrdersBidDirection() public {
        _fund(alice, quote, 10 ether);
        ICLOB.PostLimitOrderResult memory lo = _limit(clob, alice, Side.BUY, 1 ether, MIN_AMT);
        ICLOB.PostLimitOrderResult memory hi = _limit(clob, alice, Side.BUY, 2 ether, MIN_AMT);
        Order[] memory fromBest = clob.getNextOrders(hi.orderId, 2);
        assertEq(fromBest[1].id.unwrap(), 0, "from best bid nothing follows");
        Order[] memory fromWorst = clob.getNextOrders(lo.orderId, 2);
        assertEq(fromWorst[1].price, 2 ether, "walks up to a better bid");
        (Order[] memory pg,) = clob.getOrdersPaginated(2 ether, Side.BUY, 2);
        assertEq(pg[1].price, 1 ether, "paginated walks down");
    }

    // P-S04: expired maker orders removed during matching emit no OrderCanceled (CancelType.EXPIRY never used).
    function test_S04_expiryRemovalNoCancelEvent() public {
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether,
            cancelTimestamp: uint32(block.timestamp + 10), side: Side.SELL, clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        clob.postLimitOrder(alice, a);
        _limit(clob, alice, Side.SELL, 1.1 ether, MIN_AMT);
        vm.warp(block.timestamp + 11);
        _fund(bob, quote, 1 ether);
        vm.recordLogs();
        _fill(clob, bob, Side.BUY, 2 ether, MIN_AMT, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 sig = keccak256("OrderCanceled(uint256,uint256,address,uint256,uint256,uint8)");
        for (uint256 i; i < logs.length; i++) assertTrue(logs[i].topics[0] != sig, "no cancel event");
        assertEq(_bal(alice, base), 1 ether - 2 * MIN_AMT + MIN_AMT, "refund credited silently");
    }

    // P-S05: the per-tx limit counter is one slot per market shared by every caller: a non-exempt caller is
    // blocked by limits OTHER callers placed earlier in the same transaction.
    function test_S05_limitCounterSharedAcrossCallers() public {
        Placer pa = new Placer(clob);
        Placer pb = new Placer(clob);
        _fund(address(pa), base, 1 ether);
        _fund(address(pb), base, 1 ether);
        Orchestrator o = new Orchestrator();
        (bool bOk, bytes memory err) = o.run(pa, 20, pb, 1, 1 ether, MIN_AMT);
        assertFalse(bOk, "pb's first order in the tx is refused");
        assertEq(bytes4(err), BookLib.LimitsPlacedExceedsMax.selector);
    }

    // P-S06: uint8 counter: after an exempt caller places 255+ limits in one tx, tstore holds 256; observe what a
    // non-exempt caller sees afterwards in the same tx.
    function test_S06_uint8CounterAfter256() public {
        Placer ex = new Placer(clob);
        Placer pb = new Placer(clob);
        address[] memory acc = new address[](1); bool[] memory t = new bool[](1);
        acc[0] = address(ex); t[0] = true;
        mgr.setMaxLimitsExempt(acc, t);
        _fund(address(ex), base, 300 * MIN_AMT);
        _fund(address(pb), base, 30 * MIN_AMT);
        Orchestrator o = new Orchestrator();
        (bool bOk, bytes memory err) = o.run(ex, 256, pb, 20, 1 ether, MIN_AMT);
        emit log_named_uint("non-exempt placed 20 after 256 exempt (1=yes)", bOk ? 1 : 0);
        emit log_bytes(err);
        assertTrue(bOk, "uint8 counter wrapped: non-exempt caller placed 20 more in the same tx");
    }

    // P-S07: taker fee rounds down to 0 for small fills.
    function test_S07_takerFeeZeroOnSmallFill() public {
        _fund(alice, base, 1 ether);
        _limit(clob, alice, Side.SELL, 1 ether, 1 ether);
        _fund(bob, quote, 1 ether);
        ICLOB.PostFillOrderResult memory r = _fill(clob, bob, Side.BUY, 1 ether, 1999, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(r.takerFee, 0);
        assertEq(uint256(r.baseTokenAmountTraded), 1999);
    }

    // P-S08: AccountManager modifier natspec: "both that account and the owner have approved msg.sender";
    // only the account's approval is checked.
    function test_S08_operatorNeedsOnlyAccountApproval() public {
        address op = makeAddr("op");
        _fund(alice, base, 1 ether);
        vm.prank(alice);
        am.approveOperator(op, 1 << uint8(OperatorRoles.SPOT_WITHDRAW));
        vm.prank(op);
        am.withdraw(alice, address(base), 1 ether);
        assertEq(base.balanceOf(alice), 1 ether);
    }

    // P-S09: GTERouter.receive() accepts ETH that no function can return.
    function test_S09_routerEthStuck() public {
        vm.deal(bob, 1 ether);
        vm.prank(bob);
        (bool ok,) = address(router).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(address(router).balance, 1 ether);
    }

    // P-S10: packFeeRates accepts 16 tiers but getFeeAt rejects index 15.
    function test_S10_feeTier15Unreachable() public {
        FeeLibHarness h = new FeeLibHarness();
        uint16[] memory f = new uint16[](16);
        f[15] = 7;
        PackedFeeRates p = h.pack(f);
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        h.at(p, 15);
    }

    // P-S11: amend of a BUY to a different amount reverts ZeroOrder when the quote value rounds equal.
    function test_S11_amendAmountSameQuoteReverts() public {
        _fund(alice, quote, 1 ether);
        ICLOB.PostLimitOrderResult memory r = _limit(clob, alice, Side.BUY, TICK, MIN_AMT); // q = amt/1e4
        ICLOB.AmendArgs memory a = ICLOB.AmendArgs({orderId: r.orderId, amountInBase: MIN_AMT + 5, price: TICK,
            cancelTimestamp: 0, side: Side.BUY, limitOrderType: ICLOB.LimitOrderType.POST_ONLY});
        vm.prank(alice);
        vm.expectRevert(CLOB.ZeroOrder.selector);
        clob.amend(alice, a);
    }

    // P-S12: getNextOrderId natspec "Placing both limit and fill orders increment the next orderId": a limit
    // order with a clientOrderId does not.
    function test_S12_clientOrderIdDoesNotIncrement() public {
        _fund(alice, base, 1 ether);
        uint256 before = clob.getNextOrderId();
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({amountInBase: MIN_AMT, price: 1 ether,
            cancelTimestamp: 0, side: Side.SELL, clientOrderId: 7, limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED});
        vm.prank(alice);
        clob.postLimitOrder(alice, a);
        assertEq(clob.getNextOrderId(), before);
    }
}
