// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./PBase.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";

// P-06: Order.prevOrderId is set only on the in-memory copy after the order was written to storage
// (BookLib._updateBookPostOrder stores, then _updateLimitPostOrder sets order.prevOrderId in memory).
// Every stored order has prevOrderId == 0, so removing any non-head order sets limit.headOrder = order.next
// and detaches every order in front of it.
contract P_LinkedList is PBase {
    address alice = makeAddr("alice");
    address carol = makeAddr("carol");
    address bob = makeAddr("bob");
    address eve = makeAddr("eve"); // ordinary user, not exempt, no roles

    function setUp() public { _deploy(1000); }

    function test_P06_prevOrderIdNeverStored() public {
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderResult memory r1 = _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        ICLOB.PostLimitOrderResult memory r2 = _limit(clob, alice, Side.SELL, 1 ether, MIN_AMT);
        assertEq(clob.getOrder(r1.orderId).nextOrderId.unwrap(), r2.orderId);
        assertEq(clob.getOrder(r2.orderId).prevOrderId.unwrap(), 0, "prev should be r1");
    }

    function test_P06_placeAndCancel_freezesBook() public {
        // honest liquidity: alice 1 ether @ 1.0, carol 5 ether @ 1.1
        _fund(alice, base, 1 ether);
        ICLOB.PostLimitOrderResult memory ra = _limit(clob, alice, Side.SELL, 1 ether, 1 ether);
        _fund(carol, base, 5 ether);
        _limit(clob, carol, Side.SELL, 1.1 ether, 5 ether);

        // eve joins the best level behind alice and cancels at once (full refund, zero cost)
        _fund(eve, base, MIN_AMT);
        ICLOB.PostLimitOrderResult memory re = _limit(clob, eve, Side.SELL, 1 ether, MIN_AMT);
        uint256[] memory ids = new uint256[](1); ids[0] = re.orderId;
        vm.prank(eve);
        clob.cancel(eve, ICLOB.CancelArgs(ids));
        assertEq(_bal(eve, base), MIN_AMT, "eve paid nothing");

        // level 1.0 is still in the tree with numOrders 1 but no head
        assertEq(clob.getLimit(1 ether, Side.SELL).headOrder.unwrap(), 0);
        assertEq(clob.getLimit(1 ether, Side.SELL).numOrders, 1);
        (, uint256 bestAsk) = clob.getTOB();
        assertEq(bestAsk, 1 ether);
        assertEq(clob.getOrder(ra.orderId).amount, 1 ether, "alice's order still exists");

        // 1) every market buy reverts although 6 ether of asks rest on the book
        _fund(bob, quote, 10 ether);
        ICLOB.PostFillOrderArgs memory fa = ICLOB.PostFillOrderArgs({amount: 0.5 ether, priceLimit: 2 ether,
            side: Side.BUY, amountIsBase: true, fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL});
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postFillOrder(bob, fa);

        // 2) router routes revert too
        bytes[] memory hops = new bytes[](1);
        hops[0] = bytes.concat(abi.encodePacked(uint8(GTERouter.HopType.CLOB_FILL)),
            abi.encode(GTERouter.ClobHopArgs({hopType: GTERouter.HopType.CLOB_FILL, tokenOut: address(base)})));
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        router.executeRoute(address(quote), 1 ether, 0, block.timestamp, hops);

        // 3) a crossing limit buy at 1.2 fills nothing and rests ABOVE the best ask: crossed book
        ICLOB.PostLimitOrderResult memory rb = _limit(clob, bob, Side.BUY, 1.2 ether, 1 ether);
        assertEq(rb.baseTokenAmountTraded, 0, "nothing filled against 6 ether of cheaper asks");
        (uint256 bid, uint256 ask) = clob.getTOB();
        assertGt(bid, ask, "crossed book: bid 1.2 > ask 1.0");
    }

    function test_P06_honestMiddleCancel_strandsEarlierMakers() public {
        _fund(alice, base, 1 ether);
        _fund(carol, base, 1 ether);
        _fund(eve, base, 1 ether);
        ICLOB.PostLimitOrderResult memory ra = _limit(clob, alice, Side.SELL, 1 ether, 0.5 ether); // head
        ICLOB.PostLimitOrderResult memory rc = _limit(clob, carol, Side.SELL, 1 ether, 0.5 ether); // middle
        _limit(clob, eve, Side.SELL, 1 ether, 0.5 ether); // tail
        uint256[] memory ids = new uint256[](1); ids[0] = rc.orderId;
        vm.prank(carol);
        clob.cancel(carol, ICLOB.CancelArgs(ids)); // ordinary cancel of a non-head order
        // a buyer of 1 ether gets only eve's 0.5; alice (first in time priority) is skipped and stranded
        _fund(bob, quote, 10 ether);
        ICLOB.PostFillOrderResult memory r = _fill(clob, bob, Side.BUY, 1 ether, 1 ether, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL);
        assertEq(uint256(r.baseTokenAmountTraded), 0.5 ether);
        assertEq(_bal(eve, quote) > 0, true, "eve (last in queue) filled");
        assertEq(_bal(alice, quote), 0, "alice (first in queue) not filled");
        assertEq(clob.getOrder(ra.orderId).amount, 0.5 ether);
        // next buyer: level frozen
        vm.prank(bob);
        vm.expectRevert(CLOB.ZeroCostTrade.selector);
        clob.postFillOrder(bob, ICLOB.PostFillOrderArgs({amount: 0.1 ether, priceLimit: 1 ether, side: Side.BUY,
            amountIsBase: true, fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL}));
    }
}
