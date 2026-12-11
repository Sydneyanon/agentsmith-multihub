// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Arm P test base: deploys the real AccountManager, CLOBManager, CLOB (beacon) and GTERouter, wired the
// way the contest's RouterTestBase wires them (router address known to AM and CLOB). Nothing mocked; the
// launchpad, uniV2 router and permit2 addresses are unused zero/dummy addresses (only CLOB routes are used).
import {Test} from "forge-std/Test.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {GTERouter} from "contracts/router/GTERouter.sol";
import {UpgradeableBeacon} from "@openzeppelin/proxy/beacon/UpgradeableBeacon.sol";
import {ERC1967Factory} from "@solady/utils/ERC1967Factory.sol";

contract PBase is Test {
    ERC1967Factory internal pf;
    AccountManager internal am;
    CLOBManager internal mgr;
    UpgradeableBeacon internal beacon;
    GTERouter internal router;

    ERC20Harness internal base;
    ERC20Harness internal quote;
    CLOB internal clob;

    uint256 internal constant TICK = 0.0001 ether;
    uint256 internal constant MIN_AMT = 0.005 ether;

    function _deploy(uint256 maxNumLimitsPerSide) internal {
        pf = new ERC1967Factory();
        uint16[] memory mk = new uint16[](2);
        uint16[] memory tk = new uint16[](2);
        mk[0] = 3000; mk[1] = 1500; tk[0] = 5000; tk[1] = 2500;
        address tmpAm = address(new AccountManager(address(0), address(0), mk, tk));
        am = AccountManager(pf.deployAndCall(tmpAm, address(this), abi.encodeCall(AccountManager.initialize, (address(this)))));
        CLOB tmpClob = new CLOB(address(0), address(0), address(am), maxNumLimitsPerSide);
        beacon = new UpgradeableBeacon(address(tmpClob), address(this));
        address tmpMgr = address(new CLOBManager(address(beacon), address(am)));
        mgr = CLOBManager(pf.deployAndCall(tmpMgr, address(this), abi.encodeCall(CLOBManager.initialize, (address(this)))));
        router = new GTERouter(payable(address(0xBEEF)), address(0), address(am), address(mgr), address(0), address(0));
        pf.upgrade(address(am), address(new AccountManager(address(router), address(mgr), mk, tk)));
        beacon.upgradeTo(address(new CLOB(address(mgr), address(router), address(am), maxNumLimitsPerSide)));
        base = new ERC20Harness("Base", "B");
        quote = new ERC20Harness("Quote", "Q");
        clob = CLOB(_market(address(base), address(quote), 1));
    }

    function _market(address b, address q, uint256 lot) internal returns (address) {
        SettingsParams memory s = SettingsParams({
            owner: address(this), maxLimitsPerTx: 20, minLimitOrderAmountInBase: MIN_AMT, tickSize: TICK, lotSizeInBase: lot
        });
        return mgr.createMarket(b, q, s);
    }

    function _fund(address who, ERC20Harness t, uint256 amt) internal {
        t.mint(who, amt);
        vm.startPrank(who);
        t.approve(address(am), amt);
        am.deposit(who, address(t), amt);
        vm.stopPrank();
    }

    function _limit(CLOB c, address who, Side side, uint256 price, uint256 amt) internal returns (ICLOB.PostLimitOrderResult memory r) {
        ICLOB.PostLimitOrderArgs memory a = ICLOB.PostLimitOrderArgs({
            amountInBase: amt, price: price, cancelTimestamp: 0, side: side, clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
        });
        vm.prank(who);
        r = c.postLimitOrder(who, a);
    }

    function _fill(CLOB c, address who, Side side, uint256 priceLimit, uint256 amt, bool isBase, ICLOB.FillOrderType t)
        internal returns (ICLOB.PostFillOrderResult memory r)
    {
        ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
            amount: amt, priceLimit: priceLimit, side: side, amountIsBase: isBase, fillOrderType: t
        });
        vm.prank(who);
        r = c.postFillOrder(who, a);
    }

    function _bal(address who, ERC20Harness t) internal view returns (uint256) {
        return am.getAccountBalance(who, address(t));
    }

    /// counts distinct ask price levels by walking the tree from the best ask
    function _askLevels(CLOB c) internal view returns (uint256 n) {
        (, uint256 p) = c.getTOB();
        while (p != type(uint256).max) {
            n++;
            p = c.getNextBiggestPrice(p, Side.SELL);
        }
    }
}
