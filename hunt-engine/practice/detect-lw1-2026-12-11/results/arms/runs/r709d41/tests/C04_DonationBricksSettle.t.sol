// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;
import "./BaseC.sol";

contract C04_DonationBricksSettle is BaseC {
  /// subtractLoss() requires collateral.balanceOf(LP) == _totalCollateral - loss (strict).
  /// One wei of WETH sent straight to the LP contract makes balance exceed the books forever
  /// (deposit/redeem/addProceeds all move balance and books by the same amount), so every
  /// settle() reverts: put options can never be exercised.
  function test_C04_oneWeiDonation_bricksSettleForever() public {
    _bond(user, 1 ether);
    rdpxOracle.updateRdpxPrice(1e7); // in the money
    uint256[] memory ids = new uint256[](1);
    ids[0] = 0;

    weth.mint(attacker, 1);
    vm.prank(attacker, attacker);
    weth.transfer(address(vaultLp), 1);

    vm.expectRevert(bytes("Not enough collateral was sent out"));
    core.settle(ids);

    // later activity does not heal it
    skip(1 days);
    vault.updateFunding();
    weth.mint(lp1, 5 ether);
    vm.prank(lp1, lp1);
    vaultLp.deposit(5 ether, lp1);
    vm.expectRevert(bytes("Not enough collateral was sent out"));
    core.settle(ids);
  }

  function test_C04_control_noDonation_settleWorks() public {
    _bond(user, 1 ether);
    rdpxOracle.updateRdpxPrice(1e7);
    uint256[] memory ids = new uint256[](1);
    ids[0] = 0;
    core.settle(ids);
  }
}
