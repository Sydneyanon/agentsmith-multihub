// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";

import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";
import { PerpetualAtlanticVaultLP } from "contracts/perp-vault/PerpetualAtlanticVaultLP.sol";
import { MockToken } from "contracts/mocks/MockToken.sol";
import { MockRdpxEthPriceOracle } from "contracts/mocks/MockRdpxEthPriceOracle.sol";
import { MockDpxEthPriceOracle } from "contracts/mocks/MockDpxEthPriceOracle.sol";
import { MockVolatilityOracle } from "contracts/mocks/MockVolatilityOracle.sol";
import { MockOptionPricing } from "contracts/mocks/MockOptionPricing.sol";
import { MockRdpxV2ReceiptToken } from "contracts/mocks/MockRdpxV2ReceiptToken.sol";
import { RdpxReserve } from "contracts/reserve/RdpxReserve.sol";
import { RdpxV2Core } from "contracts/core/RdpxV2Core.sol";
import { RdpxV2Bond } from "contracts/core/RdpxV2Bond.sol";
import { DpxEthToken } from "contracts/dpxETH/DpxEthToken.sol";
import { RdpxDecayingBonds } from "contracts/decaying-bonds/RdpxDecayingBonds.sol";

import { MockCurveA } from "./MocksA.sol";

/// Fork-free deployment that mirrors tests/rdpxV2-core/Setup.t.sol (same roles, approvals, prices),
/// with a local Curve stand-in instead of the Arbitrum fork.
contract BaseA is Test {
  MockToken weth;
  MockToken rdpx;
  DpxEthToken dpxETH;
  MockVolatilityOracle vol;
  MockOptionPricing pricing;
  MockRdpxEthPriceOracle rdpxOracle;
  MockDpxEthPriceOracle dpxOracle;
  MockRdpxV2ReceiptToken receipt;
  RdpxReserve reserve;
  RdpxV2Bond bondNft;
  RdpxDecayingBonds decaying;
  PerpetualAtlanticVault vault;
  PerpetualAtlanticVaultLP lp;
  RdpxV2Core core;
  MockCurveA curve;

  address feeDist = address(0xFEE0);
  address alice = address(0xA11CE); // honest LP
  address user = address(0xB0B); // bonder
  address attacker = address(0xBAD);

  function setUp() public virtual {
    vm.warp(1_700_000_000);
    weth = new MockToken("Wrapped ETH", "WETH");
    rdpx = new MockToken("Rebate Token", "rDPX");
    dpxETH = new DpxEthToken();

    reserve = new RdpxReserve(address(rdpx));
    rdpx.mint(address(reserve), 1000 ether);
    receipt = new MockRdpxV2ReceiptToken(address(weth), address(dpxETH));
    bondNft = new RdpxV2Bond();

    vol = new MockVolatilityOracle();
    pricing = new MockOptionPricing();
    rdpxOracle = new MockRdpxEthPriceOracle();
    dpxOracle = new MockDpxEthPriceOracle();
    rdpxOracle.updateRdpxPrice(2e7); // 1 rDPX = 0.2 WETH
    dpxOracle.updateDpxEthPrice(1e8);

    vault = new PerpetualAtlanticVault("RDPX Vault", "PAV", address(weth), block.timestamp + 7 days);
    core = new RdpxV2Core(address(weth));
    decaying = new RdpxDecayingBonds("RDPX Decaying Bonds", "RDPXDB");
    bondNft.grantRole(bondNft.MINTER_ROLE(), address(core));
    curve = new MockCurveA(address(weth), address(dpxETH));

    lp = new PerpetualAtlanticVaultLP(address(vault), address(core), address(weth), address(rdpx), "WETH");
    reserve.grantRole(reserve.RDPXV2CORE_ROLE(), address(core));

    vault.setAddresses(
      address(pricing),
      address(rdpxOracle),
      address(vol),
      address(1),
      address(rdpx),
      address(lp),
      address(core)
    );
    core.setAddresses(
      address(0xD0D0), // AMM router (unused by these paths)
      address(curve),
      address(decaying),
      address(vault),
      address(lp),
      address(reserve),
      address(receipt),
      feeDist,
      address(0xE1E1), // reLP (inactive by default)
      address(bondNft)
    );
    core.setPricingOracleAddresses(address(rdpxOracle), address(dpxOracle));
    core.addToContractWhitelist(address(this));
    vault.addToContractWhitelist(address(this));
    vault.addToContractWhitelist(address(core));
    core.setBondDiscount(1e5);
    vault.grantRole(vault.RDPXV2CORE_ROLE(), address(core));
    dpxETH.grantRole(dpxETH.MINTER_ROLE(), address(core));
    dpxETH.grantRole(dpxETH.BURNER_ROLE(), address(core));
    decaying.grantRole(decaying.RDPXV2CORE_ROLE(), address(core));
    core.approveContractToSpend(address(rdpx), address(vault), type(uint256).max);
    core.approveContractToSpend(address(dpxETH), address(curve), type(uint256).max);
    core.approveContractToSpend(address(dpxETH), address(receipt), type(uint256).max);
    core.setBondMaturity(5 days);
    core.addAssetTotokenReserves(address(rdpx), "RDPX");
    core.addAssetTotokenReserves(address(weth), "WETH");
    core.addAssetTotokenReserves(address(dpxETH), "DPXETH");

    // honest LP seeds the vault
    weth.mint(alice, 100 ether);
    vm.startPrank(alice);
    weth.approve(address(lp), type(uint256).max);
    lp.deposit(100 ether, alice);
    vm.stopPrank();

    // bonder funds
    weth.mint(user, 1000 ether);
    rdpx.mint(user, 10000 ether);
    vm.startPrank(user);
    weth.approve(address(core), type(uint256).max);
    rdpx.approve(address(core), type(uint256).max);
    vm.stopPrank();

    core.sync();
  }

  function _bond(uint256 amt) internal returns (uint256) {
    vm.prank(user, user);
    return core.bond(amt, 0, user);
  }

  function _wethReserve() internal view returns (uint256 bal) {
    (, bal, ) = core.getReserveTokenInfo("WETH");
  }
}
