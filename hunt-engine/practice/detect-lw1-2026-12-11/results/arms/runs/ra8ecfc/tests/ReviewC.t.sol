// SPDX-License-Identifier: BUSL-1.1
pragma solidity =0.8.17;

import "core/test/TestHelpers.t.sol";
import {OrderParameters} from "seaport/lib/ConsiderationStructs.sol";

contract ReviewC is TestHelpers {
  using CollateralLookup for address;

  // ---------------------------------------------------------------------------
  // C-01: after a no-bid auction, liquidatorNFTClaim hands the NFT to the
  // liquidator but leaves the CollateralToken alive with the borrower and the
  // lien state cleared. The borrower borrows again against an NFT the protocol
  // no longer holds.
  // ---------------------------------------------------------------------------
  function testC01_staleCollateralTokenBorrowAfterLiquidatorClaim() public {
    address liquidator = address(7);
    TestNFT nft = new TestNFT(6);
    uint256 tokenId = uint256(5);
    address tokenContract = address(nft);
    uint256 collateralId = tokenContract.computeId(tokenId);

    address vaultA = _createPublicVault(strategistOne, strategistTwo, 14 days);
    _lendToVault(Lender({addr: address(2), amountToLend: 150 ether}), vaultA);
    (, ILienToken.Stack[] memory stack) = _commitToLien({
      vault: vaultA,
      strategist: strategistOne,
      strategistPK: strategistOnePK,
      tokenContract: tokenContract,
      tokenId: tokenId,
      lienDetails: blueChipDetails,
      amount: 100 ether,
      isFirstLien: true
    });

    vm.warp(block.timestamp + 11 days);
    vm.prank(liquidator);
    OrderParameters memory listedOrder = ASTARIA_ROUTER.liquidate(stack, 0);
    skip(4 days);
    vm.prank(liquidator);
    COLLATERAL_TOKEN.liquidatorNFTClaim(listedOrder);

    // NFT is gone from the protocol
    assertEq(nft.ownerOf(tokenId), liquidator);
    // but the CollateralToken still exists and the borrower still owns it
    assertEq(COLLATERAL_TOKEN.ownerOf(collateralId), address(this));
    assertEq(LIEN_TOKEN.getCollateralState(collateralId), bytes32(0));

    // a second, unrelated vault lends against the phantom collateral
    address vaultB = _createPublicVault(strategistOne, strategistTwo, 14 days);
    _lendToVault(Lender({addr: address(3), amountToLend: 50 ether}), vaultB);
    uint256 balBefore = WETH9.balanceOf(address(this));
    _commitToLien({
      vault: vaultB,
      strategist: strategistOne,
      strategistPK: strategistOnePK,
      tokenContract: tokenContract,
      tokenId: tokenId,
      lienDetails: standardLienDetails,
      amount: 40 ether,
      isFirstLien: false
    });
    assertEq(
      WETH9.balanceOf(address(this)) - balBefore,
      40 ether,
      "borrowed against nothing"
    );
    assertEq(nft.ownerOf(tokenId), liquidator, "NFT never came back");

    // and the NFT can never be deposited into Astaria again (stale idToUnderlying)
    vm.prank(liquidator);
    vm.expectRevert();
    nft.safeTransferFrom(liquidator, address(COLLATERAL_TOKEN), tokenId, "");
  }

  // ---------------------------------------------------------------------------
  // C-02: a PublicVault that buys out a lien never records it (no slope, no
  // liensOpenForEpoch). Repaying or liquidating that lien later underflows the
  // epoch lien counter: the lien can be neither repaid nor liquidated.
  // ---------------------------------------------------------------------------
  function _buyoutIntoPublicVault()
    internal
    returns (address vaultB, ILienToken.Stack[] memory newStack)
  {
    TestNFT nft = new TestNFT(1);
    address tokenContract = address(nft);
    uint256 tokenId = uint256(0);

    address vaultA = _createPublicVault(strategistOne, strategistTwo, 14 days);
    _lendToVault(Lender({addr: address(1), amountToLend: 50 ether}), vaultA);
    (, ILienToken.Stack[] memory stack) = _commitToLien({
      vault: vaultA,
      strategist: strategistOne,
      strategistPK: strategistOnePK,
      tokenContract: tokenContract,
      tokenId: tokenId,
      lienDetails: standardLienDetails,
      amount: 10 ether,
      isFirstLien: true
    });
    vm.warp(block.timestamp + 3 days);

    vaultB = _createPublicVault(strategistTwo, strategistOne, 14 days);
    _lendToVault(Lender({addr: address(5), amountToLend: 50 ether}), vaultB);
    IAstariaRouter.Commitment memory refinanceTerms = _generateValidTerms({
      vault: vaultB,
      strategist: strategistTwo,
      strategistPK: strategistTwoPK,
      tokenContract: tokenContract,
      tokenId: tokenId,
      lienDetails: refinanceLienDetails,
      amount: 10 ether,
      stack: stack
    });
    // borrower (holder of the CollateralToken) refinances into vaultB
    (newStack, ) = VaultImplementation(vaultB).buyoutLien(
      stack,
      0,
      refinanceTerms
    );
    assertEq(LIEN_TOKEN.ownerOf(newStack[0].point.lienId), vaultB);
    // the buying vault records nothing
    assertEq(PublicVault(vaultB).getSlope(), 0, "slope never added");
  }

  function testC02_boughtOutLienCannotBeRepaid() public {
    (, ILienToken.Stack[] memory newStack) = _buyoutIntoPublicVault();
    vm.warp(block.timestamp + 1 days);
    uint256 owed = LIEN_TOKEN.getOwed(newStack[0]);
    vm.deal(address(this), owed * 2);
    WETH9.deposit{value: owed * 2}();
    WETH9.approve(address(TRANSFER_PROXY), owed * 2);
    vm.expectRevert(stdError.arithmeticError);
    LIEN_TOKEN.makePayment(
      newStack[0].lien.collateralId,
      newStack,
      0,
      owed * 2
    );
  }

  function testC02_boughtOutLienCannotBeLiquidated() public {
    (, ILienToken.Stack[] memory newStack) = _buyoutIntoPublicVault();
    vm.warp(uint256(newStack[0].point.end) + 1);
    vm.prank(address(7));
    vm.expectRevert(stdError.arithmeticError);
    ASTARIA_ROUTER.liquidate(newStack, 0);
  }

  function testC02_partialPaymentWrapsSlope() public {
    (address vaultB, ILienToken.Stack[] memory newStack) = _buyoutIntoPublicVault();
    uint256 taBefore = PublicVault(vaultB).totalAssets();
    vm.deal(address(this), 1 ether);
    WETH9.deposit{value: 1 ether}();
    WETH9.approve(address(TRANSFER_PROXY), 1 ether);
    LIEN_TOKEN.makePayment(newStack[0].lien.collateralId, newStack, 0, 1 ether);
    uint256 slope = PublicVault(vaultB).getSlope();
    emit log_named_uint("vaultB slope after partial payment", slope);
    assertGt(slope, 2**47, "slope wrapped around uint48");
    vm.warp(block.timestamp + 1 days);
    emit log_named_uint("vaultB totalAssets before", taBefore);
    emit log_named_uint(
      "vaultB totalAssets +1 day",
      PublicVault(vaultB).totalAssets()
    );
    assertGt(
      PublicVault(vaultB).totalAssets(),
      taBefore + 20 ether,
      "phantom value"
    );
  }

  // ---------------------------------------------------------------------------
  // C-03: WithdrawProxy.redeem is open as soon as processEpoch runs, while the
  // withdraw reserve is still only partly transferred. An LP who redeems early
  // gets a pro-rata slice of the partial balance and forfeits the rest to the
  // LPs who redeem later.
  // ---------------------------------------------------------------------------
  function testC03_earlyWithdrawProxyRedeemerShortchanged() public {
    address lp1 = address(11);
    address lp2 = address(12);
    address vault = _createPublicVault(strategistOne, strategistTwo, 14 days);
    _lendToVault(Lender({addr: lp1, amountToLend: 50 ether}), vault);
    _lendToVault(Lender({addr: lp2, amountToLend: 50 ether}), vault);
    _lendToVault(Lender({addr: address(13), amountToLend: 50 ether}), vault);

    vm.warp(block.timestamp + 10 days);
    ILienToken.Details memory d = standardLienDetails;
    d.maxAmount = 150 ether;
    (, ILienToken.Stack[] memory stack) = _commitToLien({
      vault: vault,
      strategist: strategistOne,
      strategistPK: strategistOnePK,
      tokenContract: address(new TestNFT(1)),
      tokenId: 0,
      lienDetails: d,
      amount: 100 ether,
      isFirstLien: true
    });

    _signalWithdraw(lp1, vault);
    _signalWithdraw(lp2, vault);

    _warpToEpochEnd(vault);
    PublicVault(vault).processEpoch();
    PublicVault(vault).transferWithdrawReserve();
    WithdrawProxy wp = PublicVault(vault).getWithdrawProxy(0);

    // lp1 redeems right away
    uint256 lp1Shares = wp.balanceOf(lp1);
    vm.prank(lp1);
    uint256 lp1Got = wp.redeem(lp1Shares, lp1, lp1);

    // loan is repaid, remaining reserve arrives, lp2 redeems
    _repay(stack, 0, 200 ether, address(this));
    PublicVault(vault).transferWithdrawReserve();
    uint256 lp2Shares = wp.balanceOf(lp2);
    vm.prank(lp2);
    uint256 lp2Got = wp.redeem(lp2Shares, lp2, lp2);

    emit log_named_uint("lp1 shares", lp1Shares);
    emit log_named_uint("lp2 shares", lp2Shares);
    emit log_named_uint("lp1 got", lp1Got);
    emit log_named_uint("lp2 got", lp2Got);
    assertEq(lp1Shares, lp2Shares, "equal claims");
    assertLt(lp1Got + 20 ether, lp2Got, "early redeemer lost >20 ETH");
  }

  // ---------------------------------------------------------------------------
  // C-04: private Vault.withdraw pulls from itself with transferFrom and no
  // self-allowance: for a standard ERC20 (solmate / OZ) the owner can never
  // take idle funds back out.
  // ---------------------------------------------------------------------------
  function testC04_privateVaultWithdrawAlwaysReverts() public {
    address privateVault = _createPrivateVault(strategistOne, strategistTwo);
    _lendToPrivateVault(
      Lender({addr: strategistOne, amountToLend: 50 ether}),
      privateVault
    );
    assertEq(WETH9.balanceOf(privateVault), 50 ether);
    vm.prank(strategistOne);
    vm.expectRevert();
    Vault(privateVault).withdraw(1 ether);
    assertEq(WETH9.balanceOf(privateVault), 50 ether, "funds stuck");
  }

  // ---------------------------------------------------------------------------
  // seen-low C-S01: processEpoch reverts when every share is queued and
  // interest has accrued since the last accrue(); public accrue() unblocks it.
  // ---------------------------------------------------------------------------
  function testC_S01_processEpochRevertsFullWithdrawStaleYIntercept() public {
    address lp1 = address(11);
    TestNFT nft = new TestNFT(1);
    address vault = _createPublicVault(strategistOne, strategistTwo, 14 days);
    _lendToVault(Lender({addr: lp1, amountToLend: 50 ether}), vault);
    vm.warp(block.timestamp + 10 days);
    _commitToLien({
      vault: vault,
      strategist: strategistOne,
      strategistPK: strategistOnePK,
      tokenContract: address(nft),
      tokenId: 0,
      lienDetails: standardLienDetails,
      amount: 10 ether,
      isFirstLien: true
    });
    _signalWithdraw(lp1, vault);
    _warpToEpochEnd(vault);
    vm.expectRevert();
    PublicVault(vault).processEpoch();
    PublicVault(vault).accrue();
    PublicVault(vault).processEpoch();
    assertEq(PublicVault(vault).getCurrentEpoch(), 1);
  }
}
