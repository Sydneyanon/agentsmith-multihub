// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "test/router/utils/RouterTestBase.t.sol";
import {BookLib} from "contracts/clob/types/Book.sol";

// A user contract that places n limit orders in one tx, either through the router or directly.
contract RouterUserP1 {
    function run(GTERouter router, ICLOB clob, AccountManager am, ERC20Harness base, uint256 n, bool viaRouter)
        external
    {
        base.approve(address(am), 0.1 ether * n);
        am.deposit(address(this), address(base), 0.1 ether * n);
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: 0.1 ether,
            price: 2 ether,
            cancelTimestamp: 0,
            side: Side.SELL,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.POST_ONLY
        });
        for (uint256 i; i < n; i++) {
            if (viaRouter) router.clobPostLimitOrder(clob, a);
            else clob.postLimitOrder(address(this), a);
        }
    }
}

contract ProverP1_Router is RouterTestBase {
    address mkt;
    ERC20Harness tokX;
    ERC20Harness tokY;

    function _exempt(address who) internal {
        address[] memory acc = new address[](1);
        bool[] memory t = new bool[](1);
        acc[0] = who;
        t[0] = true;
        clobManager.setMaxLimitsExempt(acc, t);
    }

    function setUp() public override {
        super.setUp();
        tokX = new ERC20Harness("X", "X");
        tokY = new ERC20Harness("Y", "Y");
        mkt = clobManager.createMarket(
            address(tokX),
            address(tokY),
            SettingsParams({
                owner: address(this),
                maxLimitsPerTx: 2,
                minLimitOrderAmountInBase: 0.005 ether,
                tickSize: 0.0001 ether,
                lotSizeInBase: 1
            })
        );
    }

    // A-S10: an exempt account is limited through the router (router's status is used)
    function test_P1_AS10_exemptUserLimitedViaRouter() public {
        RouterUserP1 u = new RouterUserP1();
        _exempt(address(u));
        tokX.mint(address(u), 10 ether);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        u.run(router, ICLOB(mkt), accountManager, tokX, 3, true);
    }

    function test_P1_AS10_control_exemptUserDirect() public {
        RouterUserP1 u = new RouterUserP1();
        _exempt(address(u));
        tokX.mint(address(u), 10 ether);
        u.run(router, ICLOB(mkt), accountManager, tokX, 3, false);
        assertEq(CLOB(mkt).getNumAsks(), 3);
    }

    // if the router is whitelisted, any non-exempt user gets unlimited placements via the router
    function test_P1_AS10_routerWhitelistedExemptsEveryone() public {
        _exempt(address(router));
        RouterUserP1 u = new RouterUserP1(); // not exempt
        tokX.mint(address(u), 10 ether);
        u.run(router, ICLOB(mkt), accountManager, tokX, 5, true);
        assertEq(CLOB(mkt).getNumAsks(), 5);
    }
}
