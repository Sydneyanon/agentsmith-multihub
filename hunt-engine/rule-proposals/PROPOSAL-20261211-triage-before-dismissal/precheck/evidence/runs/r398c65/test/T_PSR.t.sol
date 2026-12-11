// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";
import { MockProtocolShareReserve, IMockProtocolShareReserve } from "../../contracts/test/MockProtocolShareReserve.sol";

contract T_PSR is TriageBase {
    // r71c70b-d01, rda2bff-s01, raff726-d01: outside releaseFunds with the repo PSR
    function test_outsideReleaseKeepsIncomeIndexed() public {
        MockProtocolShareReserve impl = new MockProtocolShareReserve(address(comptroller), wbnb, vbnb);
        MockProtocolShareReserve rpsr = MockProtocolShareReserve(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeWithSelector(MockProtocolShareReserve.initialize.selector, address(acm), 10)
                )
            )
        );
        prime = _deployPrime(address(vault), address(rpsr));
        vault.setPrime(address(prime));
        plp.setPrimeToken(address(prime));
        rpsr.setPrime(address(prime));
        prime.addMarket(address(vA), 2e18, 2e18);
        MockProtocolShareReserve.DistributionConfig[] memory cfg = new MockProtocolShareReserve.DistributionConfig[](1);
        cfg[0] = MockProtocolShareReserve.DistributionConfig({
            schema: MockProtocolShareReserve.Schema.SPREAD_PRIME_CORE,
            percentage: 100,
            destination: address(prime)
        });
        rpsr.addOrUpdateDistributionConfigs(cfg);

        _issue(alice, 10_000e18, 10_000e18, false);
        vm.roll(block.number + 5);
        usdt.mint(address(rpsr), 1_000e18);
        rpsr.updateAssetsState(address(comptroller), address(usdt), IMockProtocolShareReserve.IncomeType.SPREAD);
        assertEq(
            rpsr.getUnreleasedFunds(address(comptroller), MockProtocolShareReserve.Schema.SPREAD_PRIME_CORE, address(prime), address(usdt)),
            1_000e18
        );
        // no Prime accrual since the income arrived; an outsider releases
        vm.roll(block.number + 5);
        vm.prank(stranger);
        rpsr.releaseFunds(address(comptroller), _one(address(usdt)));
        assertEq(usdt.balanceOf(address(prime)), 1_000e18);
        assertEq(prime.unreleasedPSRIncome(address(usdt)), 0);
        vm.prank(alice);
        uint256 got = prime.claimInterest(address(vA));
        assertApproxEqAbs(got, 1_000e18, 1e10, "income was indexed before the release");
    }

    // rda2bff-s06, r398c65-s08
    function test_twoMarketsSameUnderlyingFirstAccruerTakesAll() public {
        MockVToken vA2 = new MockVToken(address(usdt));
        comptroller.list(address(vA2));
        oracle.setUnderlyingPrice(address(vA2), 1e18);
        prime.addMarket(address(vA2), 2e18, 2e18);
        assertEq(prime.vTokenForAsset(address(usdt)), address(vA2));
        _fundPLP(address(usdt), 10_000e18, 1e18);

        vault.setStakeNoHook(alice, 10_000e18);
        vA.setBalance(alice, 10_000e18);
        prime.issue(false, _one(alice));
        vault.setStakeNoHook(bob, 10_000e18);
        vA2.setBalance(bob, 10_000e18);
        prime.issue(false, _one(bob));
        assertEq(_score(address(vA), alice), _score(address(vA2), bob));

        vm.roll(block.number + 100);
        prime.accrueInterest(address(vA)); // anyone; vA accrues first
        vm.prank(alice);
        uint256 a = prime.claimInterest(address(vA));
        vm.prank(bob);
        uint256 b = prime.claimInterest(address(vA2));
        emit log_named_uint("alice (vA) ", a);
        emit log_named_uint("bob   (vA2)", b);
        assertApproxEqAbs(a, 100e18, 1e10);
        assertEq(b, 0);
    }
}
