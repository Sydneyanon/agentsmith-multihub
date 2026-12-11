// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;
import "./BaseC.sol";
import { stdError } from "forge-std/StdError.sol";
import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";

contract C02_SettleBlocksFunding is BaseC {
  uint256[] strikes;

  function _toEpoch1() internal {
    vm.warp(vault.genesis() + 1);
    vault.updateFundingPaymentPointer();
    assertEq(vault.latestFundingPaymentPointer(), 1);
  }

  /// Options from epoch 0 carried into epoch 1. Anyone runs calculateFunding (permissionless),
  /// then the admin settles one option. totalActiveOptions drops below
  /// fundingPaymentsAccountedFor[1] for good: payFunding for epoch 1 reverts forever, and
  /// calculateFunding cannot be redone for the strike. The LPs never get epoch 1's funding.
  function test_C02_calculateThenSettle_blocksPayFundingForEpoch() public {
    _bond(user, 1 ether); // option 0
    _bond(user, 1 ether); // option 1
    _toEpoch1();

    strikes.push(15e6);
    vm.prank(attacker, attacker);
    vault.calculateFunding(strikes);
    uint256 owed = vault.totalFundingForEpoch(1);
    assertGt(owed, 0);

    rdpxOracle.updateRdpxPrice(1e7); // rDPX falls under the 0.15 strike
    uint256[] memory ids = new uint256[](1);
    ids[0] = 0;
    core.settle(ids);

    assertLt(vault.totalActiveOptions(), vault.fundingPaymentsAccountedFor(1));
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 6));
    core.provideFunding();

    vm.prank(attacker, attacker);
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 5));
    vault.calculateFunding(strikes);

    // the epoch ends: LPs received nothing for epoch 1 although option 1 stayed live all epoch
    uint256 lpBefore = vaultLp.totalCollateral();
    vm.warp(vault.genesis() + 7 days + 1);
    vault.updateFundingPaymentPointer();
    assertEq(vault.latestFundingPaymentPointer(), 2);
    assertEq(vaultLp.totalCollateral(), lpBefore, "no funding streamed for epoch 1");
    assertFalse(core.fundingPaidFor(1));
  }

  /// No third party needed: an option bought and settled inside the same epoch before the
  /// admin pays funding leaves fundingPaymentsAccountedFor > totalActiveOptions, so the
  /// epoch's funding for every OTHER live option can never be paid.
  function test_C02_buyAndSettleSameEpoch_blocksPayFunding() public {
    _bond(user, 1 ether); // option 0, epoch 0 (carried)
    _toEpoch1();
    _bond(user, 1 ether); // option 1, bought in epoch 1
    rdpxOracle.updateRdpxPrice(1e7);
    uint256[] memory ids = new uint256[](1);
    ids[0] = 1;
    core.settle(ids);
    rdpxOracle.updateRdpxPrice(2e7);

    (, uint256 a0, ) = vault.optionPositions(0);
    (, uint256 a1, ) = vault.optionPositions(1);
    assertGt(a1, a0); // later bond needs a bit more rDPX (smaller reserve discount)
    strikes.push(15e6);
    // per-strike accounting for epoch 1 still counts the settled option 1:
    // optionsPerStrike (a0) - accountedPerStrike (a1) underflows, so option 0's funding
    // for epoch 1 cannot even be computed
    vm.prank(user, user);
    vm.expectRevert(stdError.arithmeticError);
    vault.calculateFunding(strikes);
    assertEq(vault.totalActiveOptions(), a0);
    assertEq(vault.fundingPaymentsAccountedFor(1), a1);
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 6));
    core.provideFunding();
  }
}
