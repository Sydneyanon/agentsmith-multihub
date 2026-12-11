// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import { ERC721Holder } from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";
import { PerpetualAtlanticVaultLP } from "contracts/perp-vault/PerpetualAtlanticVaultLP.sol";
import { MockToken } from "contracts/mocks/MockToken.sol";
import { MockDpxEthPriceOracle } from "contracts/mocks/MockDpxEthPriceOracle.sol";
import { MockVolatilityOracle } from "contracts/mocks/MockVolatilityOracle.sol";
import { MockOptionPricing } from "contracts/mocks/MockOptionPricing.sol";
import { MockRdpxV2ReceiptToken } from "contracts/mocks/MockRdpxV2ReceiptToken.sol";
import { RdpxReserve } from "contracts/reserve/RdpxReserve.sol";
import { RdpxV2Core } from "contracts/core/RdpxV2Core.sol";
import { RdpxV2Bond } from "contracts/core/RdpxV2Bond.sol";
import { DpxEthToken } from "contracts/dpxETH/DpxEthToken.sol";
import { RdpxDecayingBonds } from "contracts/decaying-bonds/RdpxDecayingBonds.sol";

contract StubRdpxOracle {
  uint256 public price = 2e7;
  uint256 public lpPrice = 1e8;
  bool public stale;

  function set(uint256 p) external { price = p; }
  function setLp(uint256 p) external { lpPrice = p; }
  function setStale(bool s) external { stale = s; }

  function getRdpxPriceInEth() external view returns (uint256) {
    require(!stale, "RdpxEthOracle: UPDATE_TOLERANCE_EXCEEDED");
    return price;
  }
  function getEthPriceInRdpx() external view returns (uint256) {
    require(!stale, "RdpxEthOracle: UPDATE_TOLERANCE_EXCEEDED");
    return 1e16 / price;
  }
  function getLpPriceInEth() external view returns (uint256) { return lpPrice; }
}

// premium linear in time to expiry: 0.05 WETH per option per 7 days
contract TimePricing {
  function getOptionPrice(uint256, uint256, uint256, uint256 t) external pure returns (uint256) {
    return (5e6 * t) / 7 days;
  }
}

// Curve pool stand-in: pays out dx * rate / 1e18 of the other coin, enforces min_dy like Curve.
contract MockCurve {
  address public c0;
  address public c1;
  uint256 public b0;
  uint256 public b1;
  uint256 public rate = 1e18;
  uint256 public lastMinDy;

  constructor(address _c0, address _c1) { c0 = _c0; c1 = _c1; }
  function setBalances(uint256 _b0, uint256 _b1) external { b0 = _b0; b1 = _b1; }
  function setRate(uint256 r) external { rate = r; }
  function coins(uint256 i) external view returns (address) { return i == 0 ? c0 : c1; }
  function balances(uint256 i) external view returns (uint256) { return i == 0 ? b0 : b1; }
  function exchange(int128 i, int128 j, uint256 dx, uint256 minDy) external returns (uint256 dy) {
    address tin = i == 0 ? c0 : c1;
    address tout = j == 0 ? c0 : c1;
    lastMinDy = minDy;
    dy = (dx * rate) / 1e18;
    require(dy >= minDy, "Exchange resulted in fewer coins than expected");
    IERC20(tin).transferFrom(msg.sender, address(this), dx);
    MockToken(tout).mint(msg.sender, dy);
  }
}

contract TriageBase is Test, ERC721Holder {
  RdpxV2Core core;
  RdpxV2Bond bondNft;
  PerpetualAtlanticVault vault;
  PerpetualAtlanticVaultLP lp;
  RdpxDecayingBonds decaying;
  MockToken weth;
  MockToken rdpx;
  DpxEthToken dpxETH;
  StubRdpxOracle rdpxOracle;
  MockDpxEthPriceOracle dpxOracle;
  MockRdpxV2ReceiptToken receipt;
  RdpxReserve reserve;
  MockCurve curve;
  address optionPricing;

  address alice = address(0xA11CE);
  address bob = address(0xB0B);

  function _pricing() internal virtual returns (address) {
    return address(new MockOptionPricing());
  }

  function setUp() public virtual {
    vm.warp(1_700_000_000);
    weth = new MockToken("Wrapped ETH", "WETH");
    rdpx = new MockToken("Rebate Token", "rDPX");
    dpxETH = new DpxEthToken();
    reserve = new RdpxReserve(address(rdpx));
    receipt = new MockRdpxV2ReceiptToken(address(weth), address(dpxETH));
    bondNft = new RdpxV2Bond();
    rdpx.mint(address(reserve), 100 ether);
    rdpxOracle = new StubRdpxOracle();
    dpxOracle = new MockDpxEthPriceOracle();
    optionPricing = _pricing();
    curve = new MockCurve(address(weth), address(dpxETH));

    vault = new PerpetualAtlanticVault("RDPX Vault", "PAV", address(weth), block.timestamp + 7 days);
    core = new RdpxV2Core(address(weth));
    decaying = new RdpxDecayingBonds("RDPX Decaying Bonds", "RDPXDB");
    bondNft.grantRole(bondNft.MINTER_ROLE(), address(core));
    lp = new PerpetualAtlanticVaultLP(address(vault), address(core), address(weth), address(rdpx), "WETH");
    reserve.grantRole(reserve.RDPXV2CORE_ROLE(), address(core));
    vault.setAddresses(optionPricing, address(rdpxOracle), address(new MockVolatilityOracle()), address(1), address(rdpx), address(lp), address(core));
    core.setAddresses(address(0xF00D), address(curve), address(decaying), address(vault), address(lp), address(reserve), address(receipt), address(100), address(0xBEEF), address(bondNft));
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

    // core seed reserves
    weth.mint(address(core), 50 ether);
    rdpx.mint(address(core), 1000 ether);
    core.sync();

    // LP seed
    weth.mint(address(this), 1000 ether);
    weth.approve(address(lp), type(uint256).max);
    lp.deposit(100 ether, address(this));

    // bonder
    weth.mint(alice, 1000 ether);
    rdpx.mint(alice, 10000 ether);
    vm.startPrank(alice);
    weth.approve(address(core), type(uint256).max);
    rdpx.approve(address(core), type(uint256).max);
    vm.stopPrank();
  }

  function _bond(address who, uint256 amt) internal returns (uint256) {
    vm.prank(who, who);
    return core.bond(amt, 0, who);
  }

  function _wethReserve() internal view returns (uint256 bal) {
    (, bal, ) = core.getReserveTokenInfo("WETH");
  }
}
