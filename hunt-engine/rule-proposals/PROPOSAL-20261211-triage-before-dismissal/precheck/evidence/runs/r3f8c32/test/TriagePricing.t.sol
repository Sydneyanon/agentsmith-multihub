// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./TriageBase.sol";

// premium per option: 0.05 WETH per 7 days at spot 0.2, scaled by time and inversely by spot
contract TimeSpotPricing {
  function getOptionPrice(uint256, uint256 spot, uint256, uint256 t) external pure returns (uint256) {
    return (5e6 * t * 2e7) / (7 days * spot);
  }
}

contract TriagePricing is TriageBase {
  function _pricing() internal override returns (address) {
    return address(new TimeSpotPricing());
  }

  // r709d41-s01 (b): at the exact boundary second the bonder is quoted a 0-time premium,
  // purchase() then charges a full epoch premium which comes out of the core's WETH reserve.
  function test_boundarySecondPremiumPaidByCore() public {
    uint256 g = vault.genesis();
    vm.warp(g);
    uint256 amt = 10 ether;
    (uint256 rdpxReq, uint256 wethQuoted) = core.calculateBondCost(amt, 0);
    uint256 disc = (core.bondDiscountFactor() * 1e10 * 1e2) / 1e9; // sqrt(100e18)=1e10
    uint256 noPremium = ((75e8 - disc / 2) * amt) / 1e10;
    assertEq(wethQuoted, noPremium, "quote has zero premium");

    uint256 aliceBefore = weth.balanceOf(alice);
    uint256 resBefore = _wethReserve();
    uint256 vaultBefore = weth.balanceOf(address(vault));
    _bond(alice, amt);
    uint256 paid = aliceBefore - weth.balanceOf(alice);
    uint256 premium = weth.balanceOf(address(vault)) - vaultBefore;
    uint256 resAfter = _wethReserve();
    emit log_named_uint("alice paid", paid);
    emit log_named_uint("premium charged (full epoch)", premium);
    assertEq(paid, wethQuoted);
    assertApproxEqRel(premium, (5e6 * rdpxReq) / 1e8, 1e15);
    // core reserve: + paid - premium - amt/2 ; premium was not funded by the user
    assertEq(resBefore + paid - premium - amt / 2, resAfter);

    // one second later (pointer updated) a bonder pays the premium themselves
    vm.warp(g + 1);
    (, uint256 wethQuoted2) = core.calculateBondCost(amt, 0);
    emit log_named_uint("quote 1s later", wethQuoted2);
    assertGt(wethQuoted2, wethQuoted + (premium * 9) / 10);
  }

  // r3f8c32-s02: calculateFunding bill depends on the oracle price at call time
  function test_calculateFundingTiming() public {
    _bond(alice, 10 ether);
    vm.warp(vault.genesis() + 1 hours);
    uint256[] memory s = new uint256[](1);
    s[0] = 1.5e7;
    uint256 snap = vm.snapshot();
    uint256 a = vault.calculateFunding(s);
    vm.revertTo(snap);
    rdpxOracle.set(2.2e7);
    uint256 b = vault.calculateFunding(s);
    emit log_named_uint("bill p=0.20", a);
    emit log_named_uint("bill p=0.22", b);
    assertGt(a, b); // only moves with the (TWAP) oracle price
  }
}
