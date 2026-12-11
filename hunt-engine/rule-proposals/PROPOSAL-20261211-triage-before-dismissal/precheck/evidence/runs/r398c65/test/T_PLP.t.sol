// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";

contract T_PLP is TriageBase {
    // r71c70b-s01, r71c70b-s02, rda2bff-s04, r398c65-s05, raff726-s03
    function test_sweepPastAccruedBricksPrime() public {
        _issue(alice, 10_000e18, 10_000e18, false);
        _fundPLP(address(usdt), 1_000e18, 1e18);
        vm.roll(block.number + 100);
        prime.accrueInterest(address(vA));
        assertEq(plp.tokenAmountAccrued(address(usdt)), 100e18, "accrued for Prime");

        // governance withdraws "the PLP balance" (sweep checks only balanceOf, not tokenAmountAccrued)
        plp.sweepToken(IERC20Upgradeable(address(usdt)), address(this), 950e18);
        vm.roll(block.number + 1);

        vm.expectRevert(); // 0x11 underflow in accrueTokens
        prime.accrueInterest(address(vA));
        vm.expectRevert();
        vault.setStake(alice, 20_000e18); // XVSVault deposit hook
        vm.expectRevert();
        prime.accrueInterestAndUpdateScore(alice, address(vA)); // Comptroller hook
        vm.prank(alice);
        vm.expectRevert();
        prime.claimInterest(address(vA));
        vm.expectRevert();
        plp.getEffectiveDistributionSpeed(address(usdt));
        vm.expectRevert();
        prime.calculateAPR(address(vA), alice);
    }

    // r71c70b-s10, rda2bff-s05 (vault-level effect in T_Vault)
    function test_marketWithoutPLPInitBricksPrime() public {
        _issue(alice, 10_000e18, 10_000e18, false);
        // dai is a PSR-only market: governance never initialised it in PLP
        prime.addMarket(address(vB), 2e18, 2e18);

        vm.expectRevert(abi.encodeWithSelector(PrimeLiquidityProvider.TokenNotInitialized.selector, address(dai)));
        prime.accrueInterest(address(vB));
        vm.expectRevert();
        vault.setStake(alice, 20_000e18); // xvsUpdated loops all markets
        vm.expectRevert();
        prime.accrueInterestAndUpdateScore(alice, address(vB));
        // new holders cannot be issued/claim (_initializeMarkets)
        vault.setStakeNoHook(bob, 5_000e18);
        vm.expectRevert();
        prime.issue(false, _one(bob));
        // PSR release (accrues every Prime market first) also reverts
        psr.addIncome(address(usdt), 10e18);
        address[] memory a = _one(address(usdt));
        vm.expectRevert();
        psr.releaseFunds(address(comptroller), a);
    }

    // r71c70b-s11, rda2bff-s07, r398c65-s07, raff726-s04
    function test_plpPauseOnlyDelaysClaim() public {
        _issue(alice, 10_000e18, 10_000e18, false);
        _fundPLP(address(usdt), 1_000e18, 1e18);
        vm.roll(block.number + 100);
        plp.pauseFundsTransfer();
        vm.prank(alice);
        vm.expectRevert(PrimeLiquidityProvider.FundsTransferIsPaused.selector);
        prime.claimInterest(address(vA));
        plp.resumeFundsTransfer();
        vm.prank(alice);
        uint256 got = prime.claimInterest(address(vA));
        assertApproxEqAbs(got, 100e18, 1e10, "full amount after resume");
        assertEq(usdt.balanceOf(alice), got);
    }
}

import { IERC20Upgradeable } from "@openzeppelin/contracts-upgradeable/token/ERC20/IERC20Upgradeable.sol";
