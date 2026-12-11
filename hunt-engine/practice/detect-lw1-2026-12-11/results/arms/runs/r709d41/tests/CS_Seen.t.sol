// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;
import "./BaseC.sol";

contract CS_Seen is BaseC {
  /// C-S01: calculateBondCost does nextFundingPaymentTimestamp() - block.timestamp before
  /// purchase() advances the pointer: after an epoch boundary every bond reverts until someone
  /// pokes updateFundingPaymentPointer() (permissionless, so anyone can unstick it).
  function test_CS01_bondRevertsWhilePointerStale() public {
    vm.warp(vault.genesis() + 1);
    vm.prank(user, user);
    vm.expectRevert();
    core.bond(1 ether, 0, user);
    vault.updateFundingPaymentPointer();
    _bond(user, 1 ether);
  }

  /// C-S02: the vendored RdpxEthOracle.getRdpxPriceInEth returns 1e18 decimals
  /// (lib/rdpx-eth-oracle/src/RdpxEthOracle.sol:242) while core / vault treat it as 1e8.
  /// Fed a 1e18-scaled 0.2 ETH price, rdpxRequired collapses by ~1e10.
  function test_CS02_oracleDecimalsMismatch_rdpxRequiredCollapses() public {
    (uint256 r8, ) = core.calculateBondCost(1 ether, 0);
    rdpxOracle.updateRdpxPrice(2e17); // what the real oracle returns for 0.2 ETH
    (uint256 r18, ) = core.calculateBondCost(1 ether, 0);
    emit log_named_uint("rdpxRequired 1e8 price", r8);
    emit log_named_uint("rdpxRequired 1e18 price", r18);
    assertLt(r18 * 1e9, r8);
  }

  /// C-S03: an epoch-0 option can never have funding computed: calculateFunding does
  /// (latestFundingPaymentPointer - 1) and underflows while the pointer is 0.
  function test_CS03_calculateFundingRevertsInEpoch0() public {
    _bond(user, 1 ether);
    uint256[] memory s = new uint256[](1);
    s[0] = 15e6;
    vm.prank(user, user);
    vm.expectRevert();
    vault.calculateFunding(s);
  }
}
