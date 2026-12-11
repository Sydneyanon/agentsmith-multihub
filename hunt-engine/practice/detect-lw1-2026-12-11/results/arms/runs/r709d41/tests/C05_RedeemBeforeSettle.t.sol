// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;
import "./BaseC.sol";

contract C05_RedeemBeforeSettle is BaseC {
  address lp2 = address(0x1B2);

  function _lpValue(address who) internal view returns (uint256) {
    (uint256 a, uint256 r) = vaultLp.redeemPreview(vaultLp.balanceOf(who));
    return a + (r * rdpxOracle.getRdpxPriceInEth()) / 1e8;
  }

  /// Option losses are not marked in the LP share price until settle(). Once rDPX trades under
  /// the strike, an LP can redeem (no lock, no cooldown) at the pre-loss price and leave the
  /// whole settlement loss to the LPs who stay.
  function test_C05_lpRedeemsBeforeSettle_shiftsLossToOthers() public {
    weth.mint(lp2, 100 ether);
    vm.startPrank(lp2, lp2);
    weth.approve(address(vaultLp), type(uint256).max);
    vaultLp.deposit(100 ether, lp2);
    vm.stopPrank();

    rdpx.mint(address(reserve), 1000 ether);
    for (uint256 i; i < 10; i++) _bond(user, 10 ether); // ~ 120 rDPX of puts, strike 0.15
    uint256 n = vault.totalSupply();
    rdpxOracle.updateRdpxPrice(5e6); // rDPX at 0.05: deep in the money

    // lp2 sees it and leaves first
    uint256 lp2Shares = vaultLp.balanceOf(lp2);
    vm.prank(lp2, lp2);
    vaultLp.redeem(lp2Shares, lp2, lp2);
    uint256 lp2Out = weth.balanceOf(lp2);

    uint256[] memory ids = new uint256[](n);
    for (uint256 i; i < n; i++) ids[i] = i;
    core.settle(ids);

    uint256 lp1Val = _lpValue(lp1);
    emit log_named_uint("lp2 got (deposited 100)", lp2Out);
    emit log_named_uint("lp1 value after settle (deposited 100)", lp1Val);
    assertGe(lp2Out, 100 ether, "leaver whole");
    assertLt(lp1Val + 1 ether, 100 ether, "stayer absorbs the full loss");
  }
}
