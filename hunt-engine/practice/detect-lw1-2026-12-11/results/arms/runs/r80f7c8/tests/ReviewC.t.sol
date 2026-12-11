// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import { Test } from "forge-std/Test.sol";
import { ERC721Holder } from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import { PerpetualAtlanticVault } from "contracts/perp-vault/PerpetualAtlanticVault.sol";
import { PerpetualAtlanticVaultLP } from "contracts/perp-vault/PerpetualAtlanticVaultLP.sol";
import { RdpxV2Core } from "contracts/core/RdpxV2Core.sol";
import { MockToken } from "contracts/mocks/MockToken.sol";
import { MockRdpxEthPriceOracle } from "contracts/mocks/MockRdpxEthPriceOracle.sol";
import { MockVolatilityOracle } from "contracts/mocks/MockVolatilityOracle.sol";
import { MockOptionPricing } from "contracts/mocks/MockOptionPricing.sol";

/// Fork-free setup: this contract plays rdpxV2Core (RDPXV2CORE_ROLE) and admin, as in tests/perp-vault/Setup.t.sol
contract PerpBase is Test, ERC721Holder {
  MockToken weth;
  MockToken rdpx;
  MockVolatilityOracle volOracle;
  MockOptionPricing optionPricing;
  MockRdpxEthPriceOracle priceOracle;
  PerpetualAtlanticVault vault;
  PerpetualAtlanticVaultLP lp;
  uint256 genesis;

  address alice = address(0xA11CE);
  address bob = address(0xB0B);
  address attacker = address(0xBAD);

  function setUp() public virtual {
    vm.warp(1_700_000_000);
    weth = new MockToken("Wrapped ETH", "WETH");
    rdpx = new MockToken("Rebate Token", "rDPX");
    volOracle = new MockVolatilityOracle();
    optionPricing = new MockOptionPricing();
    priceOracle = new MockRdpxEthPriceOracle();
    genesis = block.timestamp + 1 days;
    vault = new PerpetualAtlanticVault("RDPX Vault", "PAV", address(weth), genesis);
    lp = new PerpetualAtlanticVaultLP(address(vault), address(this), address(weth), address(rdpx), "WETH");
    vault.setAddresses(
      address(optionPricing), address(priceOracle), address(volOracle), address(1), address(rdpx), address(lp), address(this)
    );
    vault.grantRole(vault.RDPXV2CORE_ROLE(), address(this));
    vault.addToContractWhitelist(address(this));
    vault.updateFundingDuration(1 days);
    priceOracle.updateRdpxPrice(0.02 gwei); // 1 rdpx = 0.2 WETH, strike = 0.015 gwei

    weth.mint(address(this), 10_000 ether);
    rdpx.mint(address(this), 10_000 ether);
    weth.approve(address(vault), type(uint256).max);
    rdpx.approve(address(vault), type(uint256).max);

    _fund(alice, 1000 ether);
    _fund(bob, 1000 ether);
    _fund(attacker, 1000 ether);
  }

  function _fund(address who, uint256 amt) internal {
    weth.mint(who, amt);
    vm.prank(who);
    weth.approve(address(lp), type(uint256).max);
  }

  function _deposit(address who, uint256 amt) internal returns (uint256 s) {
    vm.prank(who);
    s = lp.deposit(amt, who);
  }
}

contract ReviewC_Perp is PerpBase {
  // ---------------------------------------------------------------- C-02
  /// Control: settlement works without a donation.
  function test_C02_control_settleWorks() public {
    _deposit(alice, 100 ether);
    (, uint256 id) = vault.purchase(10 ether, address(this));
    priceOracle.updateRdpxPrice(0.01 gwei);
    uint256[] memory ids = new uint256[](1);
    ids[0] = id;
    vault.settle(ids);
  }

  /// Any outsider sends 1 wei of WETH to the LP; every settle after that reverts.
  function test_C02_donationBricksSettle() public {
    _deposit(alice, 100 ether);
    (, uint256 id) = vault.purchase(10 ether, address(this));
    priceOracle.updateRdpxPrice(0.01 gwei); // option is ITM, settlement due

    vm.prank(attacker);
    weth.transfer(address(lp), 1); // 1 wei donation

    uint256[] memory ids = new uint256[](1);
    ids[0] = id;
    vm.expectRevert(bytes("Not enough collateral was sent out"));
    vault.settle(ids);

    // still bricked later, nothing resyncs the LP balance with _totalCollateral
    skip(3 days);
    vm.expectRevert(bytes("Not enough collateral was sent out"));
    vault.settle(ids);
  }

  // ---------------------------------------------------------------- C-03
  function _twoOptionsThenNextEpochCalc() internal returns (uint256 strike) {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1); // epoch 1
    vault.purchase(10 ether, address(this)); // id 0
    vault.purchase(10 ether, address(this)); // id 1
    strike = 0.015 gwei;
    vm.warp(genesis + 1 days + 1); // epoch 2
    uint256[] memory strikes = new uint256[](1);
    strikes[0] = strike;
    vault.calculateFunding(strikes);
    assertEq(vault.latestFundingPaymentPointer(), 2);
    assertEq(vault.fundingPaymentsAccountedFor(2), 20 ether);
  }

  function test_C03_control_payFundingWorks() public {
    _twoOptionsThenNextEpochCalc();
    vault.payFunding();
  }

  /// settle() lowers totalActiveOptions but not fundingPaymentsAccountedFor[epoch];
  /// payFunding for the epoch then reverts E6 for the rest of the epoch.
  function test_C03_settleBetweenCalculateAndPayBricksFunding() public {
    _twoOptionsThenNextEpochCalc();
    priceOracle.updateRdpxPrice(0.01 gwei);
    uint256[] memory ids = new uint256[](1);
    ids[0] = 0;
    vault.settle(ids);
    priceOracle.updateRdpxPrice(0.02 gwei);

    assertEq(vault.totalActiveOptions(), 10 ether);
    assertEq(vault.fundingPaymentsAccountedFor(2), 20 ether);

    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 6));
    vault.payFunding();

    // nothing can repair it inside the epoch: re-running calculateFunding for the strike reverts E5
    uint256[] memory strikes = new uint256[](1);
    strikes[0] = 0.015 gwei;
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 5));
    vault.calculateFunding(strikes);

    skip(20 hours);
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 6));
    vault.payFunding();
    // the remaining 10 options were never paid for in epoch 2: LP got no funding for them
    assertEq(vault.fundingRates(2), 0);
  }

  // ---------------------------------------------------------------- C-04
  function _setupAccrued() internal {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1);
    vault.purchase(100 ether, address(this)); // premium 5 WETH dripped over the epoch
    vm.warp(genesis + 1 + 12 hours); // ~2.5 WETH accrued but not yet pushed to the LP
  }

  /// Reference: if funding is pushed first, a deposit+redeem round trip earns nothing.
  function test_C04_control_noProfitWhenFundingUpdatedFirst() public {
    _setupAccrued();
    vault.updateFunding();
    uint256 before = weth.balanceOf(bob);
    uint256 s = _deposit(bob, 100 ether);
    vm.prank(bob);
    lp.redeem(s, bob, bob);
    assertLe(weth.balanceOf(bob), before);
  }

  /// deposit() prices shares before calling updateFunding(): a same-block deposit+redeem takes accrued funding.
  function test_C04_depositBeforeUpdateFundingStealsAccruedFunding() public {
    _setupAccrued();
    uint256 before = weth.balanceOf(bob);
    uint256 s = _deposit(bob, 100 ether); // shares at stale totalCollateral
    vm.prank(bob);
    lp.redeem(s, bob, bob);
    uint256 profit = weth.balanceOf(bob) - before;
    emit log_named_uint("bob same-block profit (wei)", profit);
    assertGt(profit, 1 ether); // ~1.25 WETH taken from alice's accrued funding
  }

  // ---------------------------------------------------------------- C-05
  function test_C05_control_noDurationChange() public {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1);
    vault.purchase(100 ether, address(this));
    vm.warp(genesis + 3 days);
    vault.updateFunding();
  }

  /// updateFundingDuration while an epoch is running: nextFundingPaymentTimestamp is recomputed for the
  /// past (genesis + pointer * newDuration), the current rate keeps dripping past the premium it was sized
  /// for, and updateFunding reverts for want of WETH: LP deposit/redeem, purchase and settle all stop.
  function test_C05_fundingDurationChangeMidEpochBricksVault() public {
    _deposit(alice, 100 ether);
    vm.warp(genesis + 1);
    vault.purchase(100 ether, address(this)); // 5 WETH premium for 1 day
    vm.warp(genesis + 12 hours);
    vault.updateFundingDuration(7 days); // admin uses the only setter, mid-epoch
    assertEq(vault.nextFundingPaymentTimestamp(), genesis + 7 days);
    vm.warp(genesis + 3 days);

    vm.expectRevert();
    vault.updateFunding();

    uint256 s = lp.balanceOf(alice);
    vm.prank(alice);
    vm.expectRevert();
    lp.redeem(s / 2, alice, alice);

    vm.prank(bob);
    vm.expectRevert();
    lp.deposit(1 ether, bob);
  }
}

contract ReviewC_Oracle is PerpBase {
  /// C-06: lib/rdpx-eth-oracle RdpxEthOracle.getRdpxPriceInEth() returns consult(token0, 1e18), documented
  /// "price of rDPX in ETH in 1e18 decimals"; the vault/core treat it as 1e8 (strike/1e8, collateral math).
  function test_C06_control_1e8PriceWorks() public {
    _deposit(alice, 100 ether);
    priceOracle.updateRdpxPrice(0.2e8); // 0.2 ETH in the 1e8 scale the code expects
    vault.purchase(1 ether, address(this));
  }

  function test_C06_rdpxOracle1e18ScaleBreaksPurchase() public {
    _deposit(alice, 100 ether);
    priceOracle.updateRdpxPrice(0.2e18); // same 0.2 ETH, in the scale the real oracle returns
    uint256 strike = vault.roundUp(0.2e18 - 0.2e18 / 4);
    // requiredCollateral for one rDPX option = 1e18 * 1.5e17 / 1e8 = 1.5e27 wei (1.5e9 WETH)
    assertEq((1 ether * strike) / 1e8, 1.5e27);
    vm.expectRevert(abi.encodeWithSelector(PerpetualAtlanticVault.PerpetualAtlanticVaultError.selector, 3));
    vault.purchase(1 ether, address(this));
  }
}

// ==================================================================== C-01
contract ReviewC_Core is Test {
  MockToken weth;
  RdpxV2Core core;
  address attacker = address(0xBAD);

  function setUp() public {
    weth = new MockToken("Wrapped ETH", "WETH");
    core = new RdpxV2Core(address(weth));
    core.setAddresses(
      address(0x11), address(0x12), address(0x13), address(0x14), address(0x15),
      address(0x16), address(0x17), address(0x18), address(0x19), address(0x1a)
    );
    core.addAssetTotokenReserves(address(weth), "WETH");
    weth.mint(address(core), 50 ether); // protocol WETH reserve
    core.sync();
    weth.mint(attacker, 1 ether);
    vm.prank(attacker);
    weth.approve(address(core), type(uint256).max);
  }

  function _reserve() internal view returns (uint256 bal) {
    (, bal, ) = core.getReserveTokenInfo("WETH");
  }

  function test_C01_withdrawLeavesTotalWethDelegated() public {
    assertEq(_reserve(), 50 ether);
    vm.startPrank(attacker);
    uint256 id = core.addToDelegate(1 ether, 1e8);
    core.withdraw(id);
    vm.stopPrank();
    assertEq(weth.balanceOf(attacker), 1 ether); // attacker lost nothing
    assertEq(core.totalWethDelegated(), 1 ether); // but nothing is delegated any more
    core.sync();
    assertEq(_reserve(), 49 ether); // reserve understated by 1 WETH
  }

  function test_C01_recycledDelegationBricksSync() public {
    vm.startPrank(attacker);
    for (uint256 i = 0; i < 51; i++) {
      uint256 id = core.addToDelegate(1 ether, 1e8);
      core.withdraw(id);
    }
    vm.stopPrank();
    assertEq(weth.balanceOf(attacker), 1 ether);
    assertEq(core.totalWethDelegated(), 51 ether);
    assertEq(weth.balanceOf(address(core)), 50 ether);
    // sync() (also called by ReLPContract.reLP and UniV3LiquidityAMO) now underflows
    vm.expectRevert();
    core.sync();
  }
}
