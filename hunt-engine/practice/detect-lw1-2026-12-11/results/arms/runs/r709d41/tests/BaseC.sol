// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import { Test } from "forge-std/Test.sol";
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

/// Stand-in for ReLPContract.reLP: the real one ends with IRdpxV2Core(core).sync() (ReLPContract.sol:305).
contract SyncingReLP {
  address public core;
  constructor(address _core) { core = _core; }
  function reLP(uint256) external {
    RdpxV2Core(core).sync();
  }
}

contract BaseC is Test {
  RdpxV2Core core;
  RdpxV2Bond bondNft;
  PerpetualAtlanticVault vault;
  PerpetualAtlanticVaultLP vaultLp;
  RdpxDecayingBonds decaying;
  MockToken weth;
  MockToken rdpx;
  DpxEthToken dpxETH;
  MockVolatilityOracle volOracle;
  MockOptionPricing optionPricing;
  MockRdpxEthPriceOracle rdpxOracle;
  MockDpxEthPriceOracle dpxEthOracle;
  MockRdpxV2ReceiptToken receipt;
  RdpxReserve reserve;
  SyncingReLP relp;

  address admin = address(this);
  address lp1 = address(0xA11CE);
  address user = address(0xB0B);
  address attacker = address(0xBAD);

  function setUp() public virtual {
    vm.warp(1_700_000_000);
    weth = new MockToken("Wrapped ETH", "WETH");
    rdpx = new MockToken("Rebate Token", "rDPX");
    dpxETH = new DpxEthToken();
    reserve = new RdpxReserve(address(rdpx));
    receipt = new MockRdpxV2ReceiptToken(address(weth), address(dpxETH));
    bondNft = new RdpxV2Bond();
    volOracle = new MockVolatilityOracle();
    optionPricing = new MockOptionPricing();
    rdpxOracle = new MockRdpxEthPriceOracle();
    dpxEthOracle = new MockDpxEthPriceOracle();
    rdpxOracle.updateRdpxPrice(2e7); // 1 rDPX = 0.2 WETH
    dpxEthOracle.updateDpxEthPrice(1e8);
    rdpx.mint(address(reserve), 100 ether);

    vault = new PerpetualAtlanticVault("RDPX Vault", "PAV", address(weth), block.timestamp + 7 days);
    core = new RdpxV2Core(address(weth));
    decaying = new RdpxDecayingBonds("RDPX Decaying Bonds", "RDPXDB");
    relp = new SyncingReLP(address(core));
    vaultLp = new PerpetualAtlanticVaultLP(address(vault), address(core), address(weth), address(rdpx), "WETH");

    vault.setAddresses(address(optionPricing), address(rdpxOracle), address(volOracle), address(1), address(rdpx), address(vaultLp), address(core));
    vault.grantRole(vault.RDPXV2CORE_ROLE(), address(core));
    vault.addToContractWhitelist(address(core));

    core.setAddresses(address(0x1111), address(0x2222), address(decaying), address(vault), address(vaultLp), address(reserve), address(receipt), address(100), address(relp), address(bondNft));
    core.setPricingOracleAddresses(address(rdpxOracle), address(dpxEthOracle));
    core.addAssetTotokenReserves(address(rdpx), "RDPX");
    core.addAssetTotokenReserves(address(weth), "WETH");
    core.addAssetTotokenReserves(address(dpxETH), "DPXETH");
    core.approveContractToSpend(address(rdpx), address(vault), type(uint256).max);
    core.approveContractToSpend(address(dpxETH), address(receipt), type(uint256).max);
    core.setBondDiscount(1e5);
    core.setBondMaturity(5 days);

    bondNft.grantRole(bondNft.MINTER_ROLE(), address(core));
    reserve.grantRole(reserve.RDPXV2CORE_ROLE(), address(core));
    decaying.grantRole(decaying.RDPXV2CORE_ROLE(), address(core));
    dpxETH.grantRole(dpxETH.MINTER_ROLE(), address(core));
    dpxETH.grantRole(dpxETH.BURNER_ROLE(), address(core));

    // core treasury WETH (protocol-owned, used for funding payments)
    weth.mint(address(core), 10 ether);
    core.sync();

    // honest LP
    weth.mint(lp1, 100 ether);
    vm.startPrank(lp1, lp1);
    weth.approve(address(vaultLp), type(uint256).max);
    vaultLp.deposit(100 ether, lp1);
    vm.stopPrank();

    // a bonder
    weth.mint(user, 1000 ether);
    rdpx.mint(user, 10000 ether);
    vm.startPrank(user, user);
    weth.approve(address(core), type(uint256).max);
    rdpx.approve(address(core), type(uint256).max);
    vm.stopPrank();
  }

  function _bond(address who, uint256 amount) internal returns (uint256) {
    vm.prank(who, who);
    return core.bond(amount, 0, who);
  }

  function _wethReserve() internal view returns (uint256 bal) {
    (, bal, ) = core.getReserveTokenInfo("WETH");
  }
}
