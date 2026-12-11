// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./TriageBase.sol";

contract TriageFunding is TriageBase {
  uint256 constant STRIKE = 1.5e7;

  function _strikes() internal pure returns (uint256[] memory s) {
    s = new uint256[](1);
    s[0] = STRIKE;
  }

  function _ids(uint256 id) internal pure returns (uint256[] memory s) {
    s = new uint256[](1);
    s[0] = id;
  }

  function _premiumIn() internal view returns (uint256) {
    return weth.balanceOf(address(vault));
  }

  // r3f8c32-s01: settle after calculateFunding, then provideFunding
  function test_settleAfterCalculateFunding_provideFundingReverts() public {
    _bond(alice, 10 ether);
    uint256 g = vault.genesis();
    vm.warp(g + 1 hours);
    vault.calculateFunding(_strikes());
    rdpxOracle.set(1e7);
    core.settle(_ids(0));
    // the claimed overpayment cannot happen: payFunding's accounting check fails instead
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 6));
    core.provideFunding();
  }

  // r709d41-s06 / r80f7c8-s04: drip continues after a mid-epoch settle
  function test_dripContinuesAfterSettle() public {
    _bond(alice, 10 ether);
    uint256 g = vault.genesis();
    vm.warp(g + 1 hours);
    vault.calculateFunding(_strikes());
    uint256 f = core.provideFunding();
    assertGt(f, 0);
    uint256 lpBefore = lp.totalCollateral();
    vm.warp(g + 1 days);
    rdpxOracle.set(1e7);
    (uint256 ethOut, ) = core.settle(_ids(0));
    vm.warp(g + 7 days + 1);
    vault.updateFunding();
    // LP received (almost) the whole epoch funding although the option lived ~1 day of it
    uint256 lpGain = lp.totalCollateral() + ethOut - lpBefore;
    assertApproxEqAbs(lpGain, f, 1e6);
    assertLt(weth.balanceOf(address(vault)), 1e6);
  }

  // r80f7c8-s01 / r709d41-s04: shortening fundingDuration mid-epoch strands the premium
  function test_shortenDurationStrandsFunding() public {
    _bond(alice, 10 ether);
    uint256 g = vault.genesis();
    vm.warp(g + 1 hours);
    vault.calculateFunding(_strikes());
    uint256 f = core.provideFunding();
    uint256 vaultBal = weth.balanceOf(address(vault));
    assertApproxEqAbs(vaultBal, f, 1e6);

    vm.warp(g + 2 days);
    vault.updateFundingDuration(1 days); // admin parameter change
    vault.updateFunding();
    // advance many epochs, keep streaming
    for (uint256 i = 0; i < 10; i++) {
      vm.warp(block.timestamp + 1 days);
      vault.updateFunding();
    }
    vault.updateFundingDuration(7 days); // even restoring it does not release it
    vm.warp(block.timestamp + 30 days);
    vault.updateFunding();
    uint256 stuck = weth.balanceOf(address(vault));
    emit log_named_uint("funding paid", f);
    emit log_named_uint("stuck in vault", stuck);
    assertGt(stuck, (f * 8) / 10); // ~6/7 of the epoch funding never reaches LPs
  }

  // r709d41-d02 / r80f7c8-d01: late payFunding with stale lastUpdateTime, incl. else-branch
  function test_latePayFundingConserves() public {
    _bond(alice, 10 ether);
    uint256 g = vault.genesis();
    vm.warp(g + 1 days);
    vault.updateFundingPaymentPointer();
    _bond(alice, 5 ether); // purchase in epoch 1 -> fundingRates[1] != 0, lastUpdateTime = g+1d
    uint256 lp0 = lp.totalCollateral();
    uint256 v0 = weth.balanceOf(address(vault));
    vm.warp(g + 3 days); // no updates for two days
    vault.calculateFunding(_strikes());
    uint256 f = core.provideFunding();
    vm.warp(g + 7 days + 1);
    vault.updateFunding();
    uint256 streamed = lp.totalCollateral() - lp0;
    assertApproxEqAbs(streamed, v0 + f, 1e6);
    assertLt(weth.balanceOf(address(vault)), 1e6);
  }

  // r3f8c32-d05: several epochs pass with no pointer update
  function test_skippedEpochsNoStuckFunding() public {
    _bond(alice, 10 ether);
    uint256 g = vault.genesis();
    vm.warp(g + 1 hours);
    vault.calculateFunding(_strikes());
    core.provideFunding();
    vm.warp(g + 3 * 7 days + 1 days);
    vault.updateFunding();
    assertLt(weth.balanceOf(address(vault)), 1e6);
  }

  // r709d41-s01 (a): bond reverts after boundary until pointer update; anyone can fix
  function test_bondRevertsWhilePointerStale() public {
    uint256 g = vault.genesis();
    vm.warp(g + 1);
    vm.expectRevert(stdError.arithmeticError);
    this.extBond(alice, 1 ether);
    vm.prank(bob);
    vault.updateFundingPaymentPointer();
    _bond(alice, 1 ether);
  }

  function extBond(address who, uint256 amt) external {
    _bond(who, amt);
  }

  // r709d41-s03 / r80f7c8-s11: calculateFunding before genesis underflows
  function test_calculateFundingEpoch0() public {
    _bond(alice, 10 ether);
    // pre-genesis: reverts (E5 fires before the pointer-1 underflow); nothing to fund yet
    vm.expectRevert();
    vault.calculateFunding(_strikes());
    vm.warp(vault.genesis() + 1);
    vault.calculateFunding(_strikes()); // works once pointer is 1; pre-genesis premium already paid in purchase
    core.provideFunding();
  }

  // r709d41-s05: options settleable when funding for the epoch was never paid
  function test_settleWithoutFunding() public {
    _bond(alice, 10 ether);
    vm.warp(vault.genesis() + 1 days);
    rdpxOracle.set(1e7);
    core.settle(_ids(0));
    assertFalse(core.fundingPaidFor(1));
  }

  // r709d41-s08: vault emergencyWithdraw then LP functions brick until funds returned
  function test_vaultEmergencyWithdrawBricksLp() public {
    _bond(alice, 10 ether);
    vm.warp(block.timestamp + 1 days);
    vault.pause();
    address[] memory t = new address[](1);
    t[0] = address(weth);
    uint256 before = weth.balanceOf(address(this));
    vault.emergencyWithdraw(t);
    uint256 taken = weth.balanceOf(address(this)) - before;
    vault.unpause();
    vm.warp(block.timestamp + 1 hours);
    vm.expectRevert();
    lp.redeem(1 ether, address(this), address(this));
    // admin returns funds -> LP works again
    weth.transfer(address(vault), taken);
    lp.redeem(1 ether, address(this), address(this));
  }

  // r709d41-d03: provideFunding twice per epoch
  function test_provideFundingTwice() public {
    _bond(alice, 10 ether);
    vm.warp(vault.genesis() + 1 hours);
    vault.calculateFunding(_strikes());
    core.provideFunding();
    vm.expectRevert(abi.encodeWithSelector(RdpxV2Core.RdpxV2CoreError.selector, 16));
    core.provideFunding();
  }

  // r80f7c8-s12: settle / provideFunding admin only
  function test_settleProvideFundingAdminOnly() public {
    _bond(alice, 10 ether);
    vm.warp(vault.genesis() + 1 hours);
    vm.prank(alice, alice);
    vm.expectRevert();
    core.provideFunding();
    vm.prank(alice, alice);
    vm.expectRevert();
    core.settle(_ids(0));
  }

  // r80f7c8-s03: LP works while vault paused
  function test_lpWorksWhileVaultPaused() public {
    vault.pause();
    lp.deposit(1 ether, address(this));
    lp.redeem(1 ether, address(this), address(this));
  }

  // r3f8c32-s07: purchase ignores `to`
  function test_purchaseIgnoresTo() public {
    vault.grantRole(vault.RDPXV2CORE_ROLE(), address(this));
    weth.approve(address(vault), type(uint256).max);
    (, uint256 id) = vault.purchase(1 ether, alice);
    assertEq(vault.ownerOf(id), address(core));
  }

}
