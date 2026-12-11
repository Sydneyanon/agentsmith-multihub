// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./ReviewABase.sol";

contract ReviewASeenTest is ReviewABase {

    /// Seen: a build in the market's deployment block lands in the dummy position 0
    /// (market == address(0)); unwind then calls address(0) and always reverts.
    function test_S_build_in_deploy_block_lands_in_position_zero() public {
        vm.warp(T0);
        ovl = IOverlayTokenNew(vm.deployCode("OverlayToken.sol:OverlayTokenNew"));
        mothership = new OverlayV1Mothership(FEE_TO, .0015e18, .5e18, .5e18);
        mothership.setOVL(address(ovl));
        IOvlAdminA(address(ovl)).grantRole(IOvlAdminA(address(ovl)).ADMIN_ROLE(), address(mothership));
        marketFeed = new MockPoolA(QUOTE, ETH, 46000, 1e24);
        ovlFeed = new MockPoolA(address(ovl), ETH, 0, 1e24);
        market = _deployMarket(ovlFeed, marketFeed);
        collateral = new OverlayV1OVLCollateral("", address(mothership));
        mothership.initializeCollateral(address(collateral));
        market.addCollateral(address(collateral));
        collateral.setMarketInfo(address(market), .06e18, .5e18, 100);
        // depth of the constructor price point is 0 -> cap 0 -> intake divides by 0 (BAL#004):
        // the build reverts, so no funds can reach position 0. Recorded as sound.
        UserA alice = _user(1000e18);
        vm.expectRevert(bytes("BAL#004"));
        alice.build(collateral, address(market), 1000e18, 1, true);
    }

    /// Seen: with marginMaintenance * leverage > 1 a profitable long is "liquidatable"
    /// and liquidate() underflows on pos.cost - value.
    function test_S_liquidate_underflows_when_value_exceeds_cost() public {
        _setUpAll();
        UserA alice = _user(1000e18);
        uint id = alice.build(collateral, address(market), 100e18, 20, true);
        vm.warp(T0 + 60);
        marketFeed.setTick(45800); // price up ~2%
        uint v = collateral.value(id);
        (,,,,,, uint cost) = collateral.positions(id);
        emit log_named_uint("value", v);
        emit log_named_uint("cost", cost);
        require(v > cost, "not in profit");
        UserA liq = _user(0);
        vm.expectRevert();
        liq.liquidate(collateral, id, address(liq));
    }
}
