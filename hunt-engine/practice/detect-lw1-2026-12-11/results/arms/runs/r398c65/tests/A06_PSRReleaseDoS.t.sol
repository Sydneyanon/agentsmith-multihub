// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";
import { MarketNotSupported } from "../../contracts/Tokens/Prime/Prime.sol";
import { MockProtocolShareReserve, IMockProtocolShareReserve } from "../../contracts/test/MockProtocolShareReserve.sol";

/// A-06: Prime.updateAssetsState reverts (MarketNotSupported / InvalidComptroller) when the PSR reports a release of
/// an asset that is not a Prime market, or of another pool. The repo's PSR (contracts/test/MockProtocolShareReserve.sol)
/// calls updateAssetsState on every distribution target, also with a zero transfer, so every release of a non-Prime
/// asset reverts and the DEFAULT-schema share (treasury, risk fund) stays locked in the PSR.
contract A06_PSRReleaseDoS is BaseA {
    function test_A06_nonPrimeAssetReleaseReverts() public {
        acm = new AACM();
        acm.setAdmin(address(this), true);
        comptroller = new AComptroller();
        MockProtocolShareReserve impl = new MockProtocolShareReserve(address(comptroller), WBNB, VBNB);
        MockProtocolShareReserve rsv = MockProtocolShareReserve(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeWithSelector(MockProtocolShareReserve.initialize.selector, address(acm), uint256(10))
                )
            )
        );
        _deploy(address(rsv), 0);
        rsv.setPrime(address(prime));

        address treasury = address(0x7EA);
        MockProtocolShareReserve.DistributionConfig[] memory cfg = new MockProtocolShareReserve.DistributionConfig[](2);
        cfg[0] = MockProtocolShareReserve.DistributionConfig(MockProtocolShareReserve.Schema.SPREAD_PRIME_CORE, 100, address(prime));
        cfg[1] = MockProtocolShareReserve.DistributionConfig(MockProtocolShareReserve.Schema.DEFAULT, 100, treasury);
        rsv.addOrUpdateDistributionConfigs(cfg);

        // core-pool income in a non-Prime asset
        AToken usdt = new AToken("USDT", 18);
        usdt.mint(address(rsv), 1_000e18);
        rsv.updateAssetsState(address(comptroller), address(usdt), IMockProtocolShareReserve.IncomeType.SPREAD);

        address[] memory assets = new address[](1);
        assets[0] = address(usdt);
        vm.prank(address(0x1234)); // anyone
        vm.expectRevert(MarketNotSupported.selector);
        rsv.releaseFunds(address(comptroller), assets);
        assertEq(usdt.balanceOf(treasury), 0);
        assertEq(usdt.balanceOf(address(rsv)), 1_000e18);
    }
}
