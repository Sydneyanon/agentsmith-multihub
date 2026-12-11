// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import { ERC721Holder } from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";
import { PerpetualAtlanticVaultLP } from "contracts/perp-vault/PerpetualAtlanticVaultLP.sol";
import { MockToken } from "contracts/mocks/MockToken.sol";
import { MockVolatilityOracle } from "contracts/mocks/MockVolatilityOracle.sol";
import { MockOptionPricing } from "contracts/mocks/MockOptionPricing.sol";
import { StubRdpxOracle } from "./TriageBase.sol";

// Vault with this test contract in the core role (as in the project's perp-vault tests)
contract TriageVaultOnly is Test, ERC721Holder {
  PerpetualAtlanticVault vault;
  PerpetualAtlanticVaultLP lp;
  MockToken weth;
  MockToken rdpx;
  StubRdpxOracle oracle;
  address alice = address(0xA11CE);

  function setUp() public {
    vm.warp(1_700_000_000);
    weth = new MockToken("WETH", "WETH");
    rdpx = new MockToken("rDPX", "rDPX");
    oracle = new StubRdpxOracle();
    vault = new PerpetualAtlanticVault("V", "V", address(weth), block.timestamp + 7 days);
    lp = new PerpetualAtlanticVaultLP(address(vault), address(this), address(weth), address(rdpx), "WETH");
    vault.setAddresses(address(new MockOptionPricing()), address(oracle), address(new MockVolatilityOracle()), address(1), address(rdpx), address(lp), address(this));
    vault.grantRole(vault.RDPXV2CORE_ROLE(), address(this));
    vault.addToContractWhitelist(address(this));
    weth.mint(address(this), 100 ether);
    rdpx.mint(address(this), 1000 ether);
    weth.approve(address(vault), type(uint256).max);
    rdpx.approve(address(vault), type(uint256).max);
    weth.mint(alice, 15 ether);
    vm.startPrank(alice);
    weth.approve(address(lp), type(uint256).max);
    lp.deposit(15 ether, alice);
    vm.stopPrank();
  }

  // r3f8c32-s03 / s04: LP left with only rDPX (all collateral locked and settled)
  function test_onlyRdpxLeft() public {
    // strike 1.5e7, 100 options -> exactly 15 WETH collateral locked
    vault.purchase(100 ether, address(this));
    assertEq(lp.totalAvailableCollateral(), 0);
    oracle.set(1e7);
    uint256[] memory ids = new uint256[](1);
    ids[0] = 0;
    vault.settle(ids);
    assertEq(lp.totalCollateral(), 0);
    assertEq(lp.rdpxCollateral(), 100 ether);
    // same second: redeem reverts (nothing streamed yet)
    vm.prank(alice);
    vm.expectRevert(bytes("ZERO_ASSETS"));
    lp.redeem(15 ether, alice, alice);
    // deposit does not divide by zero: rDPX value keeps the denominator > 0
    weth.mint(address(this), 1 ether);
    weth.approve(address(lp), type(uint256).max);
    lp.deposit(1 ether, address(this));
    // one second later the streamed premium makes totalCollateral > 0 and the LP exits with its rDPX
    vm.warp(block.timestamp + 1);
    uint256 sh = lp.balanceOf(alice);
    vm.prank(alice);
    (uint256 a, uint256 r) = lp.redeem(sh, alice, alice);
    assertGt(a, 0);
    assertGt(r, 90 ether);
  }
}
