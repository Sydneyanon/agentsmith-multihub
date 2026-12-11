// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import { PerpBase } from "./ReviewC.t.sol";
import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";
import { PerpetualAtlanticVaultLP } from "contracts/perp-vault/PerpetualAtlanticVaultLP.sol";
import { stdError } from "forge-std/StdError.sol";

contract ReviewC_Seen is PerpBase {
  /// C-S01: shortening fundingDuration mid-epoch strands the undripped part of the epoch premium in the vault.
  function test_CS01_durationDecreaseStrandsPremium() public {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1);
    vault.purchase(100 ether, address(this)); // 5 WETH for epoch 1
    vm.warp(genesis + 12 hours);
    vault.updateFundingDuration(6 hours);
    vm.warp(genesis + 30 days);
    vault.updateFunding();
    emit log_named_uint("WETH left in vault", weth.balanceOf(address(vault)));
    assertGt(weth.balanceOf(address(vault)), 3.7 ether); // ~3.75 of 5 WETH never reaches LPs
  }

  /// C-S02: if genesis - deploy time > fundingDuration, updateFunding (and so LP deposit) underflows until then.
  function test_CS02_updateFundingRevertsLongBeforeGenesis() public {
    PerpetualAtlanticVault v2 = new PerpetualAtlanticVault("V", "V", address(weth), block.timestamp + 3 days);
    v2.updateFundingDuration(1 days);
    v2.setAddresses(
      address(optionPricing), address(priceOracle), address(volOracle), address(1), address(rdpx), address(new PerpetualAtlanticVaultLP(address(v2), address(this), address(weth), address(rdpx), "WETH")), address(this)
    );
    vm.expectRevert(stdError.arithmeticError); // arithmetic underflow: block.timestamp - (genesis - fundingDuration)
    v2.updateFunding();
    vm.warp(block.timestamp + 2 days);
    v2.updateFunding(); // fine once inside the first window
  }

  /// C-S03: vault pause does not stop LP deposit/redeem (updateFunding is not pausable).
  function test_CS03_lpWorksWhileVaultPaused() public {
    _deposit(alice, 100 ether);
    vault.pause();
    uint256 s = _deposit(bob, 10 ether);
    vm.prank(bob);
    lp.redeem(s, bob, bob);
  }

  /// C-S04: after settle mid-epoch the funding rate keeps dripping the settled options' premium to LPs.
  function test_CS04_dripContinuesAfterSettle() public {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1);
    (, uint256 id) = vault.purchase(100 ether, address(this));
    uint256 rateBefore = vault.fundingRates(1);
    priceOracle.updateRdpxPrice(0.01 gwei);
    uint256[] memory ids = new uint256[](1);
    ids[0] = id;
    vault.settle(ids);
    assertEq(vault.totalActiveOptions(), 0);
    assertEq(vault.fundingRates(1), rateBefore);
  }
}
