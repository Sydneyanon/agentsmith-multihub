// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./TriageBase.sol";
import { UniV2LiquidityAMO } from "contracts/amo/UniV2LiquidityAmo.sol";
import { UniV3LiquidityAMO } from "contracts/amo/UniV3LiquidityAmo.sol";

contract MockV2Router {
  MockToken public lpToken;
  constructor() { lpToken = new MockToken("LP", "LP"); }
  function addLiquidity(address a, address b, uint256 amtA, uint256 amtB, uint256, uint256, address to, uint256)
    external returns (uint256, uint256, uint256) {
    IERC20(a).transferFrom(msg.sender, address(this), amtA / 2);
    IERC20(b).transferFrom(msg.sender, address(this), amtB / 2);
    lpToken.mint(to, 1 ether);
    return (amtA / 2, amtB / 2, 1 ether);
  }
}

contract TriageCore is TriageBase {
  function _ids(uint256 id) internal pure returns (uint256[] memory s) {
    s = new uint256[](1);
    s[0] = id;
  }

  // r1f0127-d01: stale totalWethDelegated after withdraw: bond() itself still works
  function test_staleDelegatedDoesNotBreakBond() public {
    weth.mint(bob, 10 ether);
    vm.startPrank(bob, bob);
    weth.approve(address(core), type(uint256).max);
    uint256 id = core.addToDelegate(10 ether, 10e8);
    core.withdraw(id);
    vm.stopPrank();
    assertEq(core.totalWethDelegated(), 10 ether); // stale
    _bond(alice, 1 ether); // ordinary bond does not revert
  }

  // r709d41-s11 / r80f7c8-s06: delegate frozen while paused; emergencyWithdraw sweeps it
  function test_delegateFrozenWhilePaused() public {
    weth.mint(bob, 10 ether);
    vm.startPrank(bob, bob);
    weth.approve(address(core), type(uint256).max);
    uint256 id = core.addToDelegate(10 ether, 10e8);
    vm.stopPrank();
    core.pause();
    vm.prank(bob, bob);
    vm.expectRevert();
    core.withdraw(id);
    core.unpause();
    vm.prank(bob, bob);
    core.withdraw(id); // recovers once unpaused
  }

  // r709d41-s12 / r80f7c8-s08: decaying bond owner field stale after transfer
  function test_decayingBondOwnerStale() public {
    decaying.mint(alice, block.timestamp + 10 days, 5 ether);
    uint256 id = 1;
    vm.prank(alice);
    decaying.transferFrom(alice, bob, id);
    (address owner, , ) = decaying.bonds(id);
    assertEq(owner, alice); // stale
    // core uses ownerOf: alice cannot use it, bob can
    vm.prank(alice, alice);
    vm.expectRevert(abi.encodeWithSelector(RdpxV2Core.RdpxV2CoreError.selector, 9));
    core.bond(1 ether, id, alice);
    weth.mint(bob, 10 ether);
    vm.startPrank(bob, bob);
    weth.approve(address(core), type(uint256).max);
    core.bond(1 ether, id, bob);
    vm.stopPrank();
  }

  // r80f7c8-s13: dpxETH paused -> bond reverts
  function test_dpxEthPausedBlocksBond() public {
    dpxETH.pause();
    vm.prank(alice, alice);
    vm.expectRevert();
    core.bond(1 ether, 0, alice);
    dpxETH.unpause();
    _bond(alice, 1 ether);
  }

  // r1f0127-s04: redeem works while core paused (own matured bond only)
  function test_redeemWhilePaused() public {
    uint256 r = _bond(alice, 1 ether);
    vm.warp(block.timestamp + 6 days);
    core.pause();
    vm.startPrank(alice, alice);
    bondNft.approve(address(core), 0);
    uint256 got = core.redeem(0, alice);
    vm.stopPrank();
    assertEq(got, r);
    assertEq(receipt.balanceOf(alice), r);
  }

  // r3f8c32-s06: removeAssetFromtokenReserves leaves reserveTokens wrong; a second removal corrupts reservesIndex
  function test_removeAssetCorruptsIndex() public {
    MockToken a = new MockToken("A", "A");
    MockToken b = new MockToken("B", "B");
    MockToken c = new MockToken("C", "C");
    core.addAssetTotokenReserves(address(a), "A");
    core.addAssetTotokenReserves(address(b), "B");
    core.addAssetTotokenReserves(address(c), "C");
    core.removeAssetFromtokenReserves("B"); // C moves to B's slot, reserveTokens drops "C" instead of "B"
    core.removeAssetFromtokenReserves("A"); // C moves to A's slot, but reservesIndex["B"] is updated instead of ["C"]
    // C is still a reserve asset in the array...
    (address addr4, , string memory sym4) = core.reserveAsset(4);
    assertEq(addr4, address(c));
    assertEq(sym4, "C");
    // ...but cannot be looked up or removed by its symbol
    assertEq(core.reservesIndex("C"), 5);
    vm.expectRevert();
    core.getReserveTokenInfo("C");
    vm.expectRevert();
    core.removeAssetFromtokenReserves("C");
    // nor re-added
    vm.expectRevert(bytes("RdpxV2Core: asset already exists"));
    core.addAssetTotokenReserves(address(c), "C");
    // removing the already-removed symbol "B" removes C instead
    assertEq(core.reservesIndex("B"), 4);
    core.removeAssetFromtokenReserves("B");
    assertEq(_len(), 4); // ZERO, RDPX, WETH, DPXETH: C is gone, via symbol "B"
  }

  function _len() internal view returns (uint256 n) {
    while (true) {
      try core.reserveAsset(n) returns (address, uint256, string memory) { n++; } catch { break; }
    }
  }

  // r1f0127-s02: _curveSwap minOut uses the inverse price -> slippage bound far looser than 0.5%
  function test_curveSwapMinOutInverted() public {
    weth.grantRole(weth.MINTER_ROLE(), address(curve));
    dpxETH.grantRole(dpxETH.MINTER_ROLE(), address(curve));
    curve.setBalances(100 ether, 300 ether);
    // lowerDepeg: dpxETH at 0.95 ETH, fair ETH->dpxETH out = 1/0.95 = 1.0526 per ETH
    dpxOracle.updateDpxEthPrice(0.95e8);
    curve.setRate(0.951e18); // pool manipulated: pays 0.951 dpxETH per ETH (~9.7% below fair)
    uint256 out = core.lowerDepeg(0, 10 ether, 0, 0);
    uint256 ten = 10 ether;
    uint256 fair = (ten * 1e8) / 0.95e8;
    emit log_named_uint("lowerDepeg minOut used", curve.lastMinDy());
    emit log_named_uint("lowerDepeg out", out);
    emit log_named_uint("fair out", fair);
    assertLt(out, (fair * 91) / 100); // accepted with >9% loss although slippageTolerance is 0.5%

    // upperDepeg: dpxETH at 1.05 ETH, fair dpxETH->ETH out = 1.05 per dpxETH
    curve.setBalances(300 ether, 100 ether);
    dpxOracle.updateDpxEthPrice(1.05e8);
    curve.setRate(0.953e18);
    uint256 out2 = core.upperDepeg(10 ether, 0);
    uint256 fair2 = (10 ether * 1.05e8) / 1e8;
    emit log_named_uint("upperDepeg minOut used", curve.lastMinDy());
    emit log_named_uint("upperDepeg out", out2);
    assertLt(out2, (fair2 * 91) / 100);
  }

  // r1f0127-s07: no max-cost parameter; cost moves with oracle price
  function test_bondCostMovesWithPrice() public {
    (uint256 r1, uint256 w1) = core.calculateBondCost(10 ether, 0);
    rdpxOracle.set(1.6e7);
    (uint256 r2, uint256 w2) = core.calculateBondCost(10 ether, 0);
    // rDPX leg value at the oracle price stays the same
    assertApproxEqRel(r1 * 2e7, r2 * 1.6e7, 1e12);
    emit log_named_uint("weth before", w1);
    emit log_named_uint("weth after", w2);
  }

  // r3f8c32-s11: delegate split rounding loses nothing
  function test_delegateRounding() public {
    weth.mint(bob, 100 ether);
    vm.startPrank(bob, bob);
    weth.approve(address(core), type(uint256).max);
    uint256 id = core.addToDelegate(100 ether, 7e8);
    vm.stopPrank();
    uint256[] memory amts = new uint256[](1);
    amts[0] = 3 ether + 7;
    vm.prank(alice, alice);
    (uint256 userR, uint256[] memory dR) = core.bondWithDelegate(alice, amts, _ids(id), 0);
    // _stake deposits x/2 and the receipt mock mints half of that: totals equal amount/4 up to rounding wei
    assertApproxEqAbs(userR + dR[0], amts[0] / 4, 2);
  }

  // r709d41-s09: stale TWAP oracle -> bond / LP deposit / settle revert, LP redeem works
  function test_oracleStale() public {
    _bond(alice, 10 ether);
    rdpxOracle.setStale(true);
    vm.prank(alice, alice);
    vm.expectRevert(bytes("RdpxEthOracle: UPDATE_TOLERANCE_EXCEEDED"));
    core.bond(1 ether, 0, alice);
    vm.expectRevert(bytes("RdpxEthOracle: UPDATE_TOLERANCE_EXCEEDED"));
    lp.deposit(1 ether, address(this));
    lp.redeem(1 ether, address(this), address(this));
    rdpxOracle.setStale(false);
    _bond(alice, 1 ether);
  }

  // r3f8c32-s10: LP price scale only feeds views
  function test_lpPriceViewOnly() public {
    rdpxOracle.setLp(1e18);
    assertEq(core.getLpPrice(), 1e18);
    uint256 r = _bond(alice, 1 ether);
    rdpxOracle.setLp(1e8);
    vm.warp(block.timestamp + 1);
    uint256 r2 = _bond(alice, 1 ether);
    assertEq(r, r2);
  }

  // r1f0127-s05: last LP exit leaves only dust
  function test_lastLpLeavesDust() public {
    _bond(alice, 10 ether);
    vm.warp(vault.genesis() + 1 hours);
    rdpxOracle.set(1e7);
    core.settle(_ids(0));
    lp.redeem(lp.balanceOf(address(this)), address(this), address(this));
    assertEq(lp.totalSupply(), 0);
    emit log_named_uint("lp weth left", weth.balanceOf(address(lp)));
    emit log_named_uint("lp rdpx left", rdpx.balanceOf(address(lp)));
    assertLt(rdpx.balanceOf(address(lp)), 10);
    assertLt(lp.totalCollateral(), 10);
  }

  // r709d41-s07 / r80f7c8-s07: UniV2 AMO does not sync core reserves
  function test_univ2AmoNoSync() public {
    UniV2LiquidityAMO amo = new UniV2LiquidityAMO();
    MockV2Router router = new MockV2Router();
    amo.setAddresses(address(rdpx), address(weth), address(router.lpToken()), address(core), address(rdpxOracle), address(1), address(router));
    core.approveContractToSpend(address(rdpx), address(amo), type(uint256).max);
    core.approveContractToSpend(address(weth), address(amo), type(uint256).max);
    uint256 before = _wethReserve();
    amo.addLiquidity(10 ether, 10 ether, 0, 0);
    uint256 actual = weth.balanceOf(address(core)) - core.totalWethDelegated();
    assertEq(_wethReserve(), before); // stale
    assertEq(actual, before - 5 ether);
    core.sync(); // anyone can fix
    assertEq(_wethReserve(), actual);
  }

  // r3f8c32-s08: recoverERC721 to the core works (core is ERC721Holder)
  function test_univ3RecoverErc721() public {
    UniV3LiquidityAMO amo = new UniV3LiquidityAMO(address(rdpx), address(core));
    decaying.mint(address(amo), block.timestamp + 1 days, 1 ether);
    amo.recoverERC721(address(decaying), 1);
    assertEq(decaying.ownerOf(1), address(core));
  }

  // r3f8c32-s05: LP constructor zero address check
  function test_lpConstructorZero() public {
    vm.expectRevert();
    new PerpetualAtlanticVaultLP(address(0), address(core), address(weth), address(rdpx), "WETH");
    vm.expectRevert();
    new PerpetualAtlanticVaultLP(address(vault), address(core), address(weth), address(0), "WETH");
  }

  // r80f7c8-s02: updateFunding underflows when genesis is more than one duration away
  function test_updateFundingFarGenesis() public {
    PerpetualAtlanticVault v = new PerpetualAtlanticVault("V", "V", address(weth), block.timestamp + 30 days);
    PerpetualAtlanticVaultLP l = new PerpetualAtlanticVaultLP(address(v), address(core), address(weth), address(rdpx), "WETH");
    v.setAddresses(optionPricing, address(rdpxOracle), address(1), address(1), address(rdpx), address(l), address(core));
    weth.approve(address(l), type(uint256).max);
    vm.expectRevert(stdError.arithmeticError);
    l.deposit(1 ether, address(this));
    vm.warp(block.timestamp + 23 days);
    l.deposit(1 ether, address(this));
  }
}
