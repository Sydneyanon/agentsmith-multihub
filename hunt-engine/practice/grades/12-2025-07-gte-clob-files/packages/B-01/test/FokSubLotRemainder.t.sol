// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side} from "contracts/clob/types/Order.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";

contract FokSubLotRemainder is PoCTestBase {
    uint256 constant TICK = 0.0001 ether;

    function _fund(address who, ERC20Harness token, uint256 amount) internal {
        token.mint(who, amount);
        vm.startPrank(who);
        token.approve(address(accountManager), amount);
        accountManager.deposit(who, address(token), amount);
        vm.stopPrank();
    }

    function test_fokSellRevertsWhenOnlySubLotDustIsUnfilled() external {
        ERC20Harness q = new ERC20Harness("Q", "Q");
        ERC20Harness b = new ERC20Harness("B", "B");
        CLOB lotClob = CLOB(
            clobManager.createMarket(
                address(b),
                address(q),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 0.01 ether,
                    tickSize: TICK,
                    lotSizeInBase: 0.01 ether
                })
            )
        );
        address maker = makeAddr("maker");
        address taker = makeAddr("taker");
        _fund(maker, q, 100 ether);
        _fund(taker, b, 10 ether);

        // Deep bid: 10 base at price 1
        vm.prank(maker);
        lotClob.postLimitOrder(
            maker,
            ICLOB.PostLimitOrderArgs({
                amountInBase: 10 ether,
                price: 1 ether,
                cancelTimestamp: 0,
                side: Side.BUY,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
            })
        );

        // Taker FOK sell of 1.005 base: book has 10 base of depth; only 0.005 (half a lot) can't be filled
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: 1.005 ether,
            priceLimit: 0,
            side: Side.SELL,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
        });
        vm.prank(taker);
        vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
        lotClob.postFillOrder(taker, a);

        // Same amount as IOC fills 1.00: the only unfilled part is the 0.005 dust the README says FOK should tolerate
        a.fillOrderType = ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL;
        vm.prank(taker);
        ICLOB.PostFillOrderResult memory r = lotClob.postFillOrder(taker, a);
        assertEq(uint256(-r.baseTokenAmountTraded), 1 ether, "IOC fills all but the sub-lot dust");
    }
}
