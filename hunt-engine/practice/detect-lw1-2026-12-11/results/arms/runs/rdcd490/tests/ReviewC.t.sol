// SPDX-License-Identifier: BUSL-1.1
pragma solidity =0.8.17;

import "forge-std/Test.sol";
import {MockERC20} from "solmate/test/utils/mocks/MockERC20.sol";
import {ERC20} from "solmate/tokens/ERC20.sol";
import {stdError} from "forge-std/StdError.sol";

import "core/test/TestHelpers.t.sol";

/// Reviewer C (state over time). No ffi: single-leaf merkle trees (root == leaf, empty proof)
/// and vm.sign for the strategist signature.
contract ReviewCTest is TestHelpers {
  using CollateralLookup for address;

  function _termsNoFfi(
    address vault,
    uint256 pk,
    address tokenContract,
    uint256 tokenId,
    ILienToken.Details memory details,
    uint256 amount,
    ILienToken.Stack[] memory stack
  ) internal returns (IAstariaRouter.Commitment memory c) {
    bytes memory vd = abi.encode(
      IUniqueValidator.Details({
        version: uint8(1),
        token: tokenContract,
        tokenId: tokenId,
        borrower: address(0),
        lien: details
      })
    );
    IAstariaRouter.StrategyDetailsParam memory strat = IAstariaRouter
      .StrategyDetailsParam({
        version: uint8(0),
        deadline: block.timestamp + 10 days,
        vault: vault
      });
    bytes32 root = keccak256(vd);
    bytes32 digest = keccak256(
      _generateEncodedStrategyData(vault, strat.deadline, root)
    );
    (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
    c = IAstariaRouter.Commitment({
      tokenContract: tokenContract,
      tokenId: tokenId,
      lienRequest: IAstariaRouter.NewLienRequest({
        strategy: strat,
        nlrDetails: vd,
        merkle: IAstariaRouter.MerkleData({
          root: root,
          proof: new bytes32[](0)
        }),
        stack: stack,
        amount: amount,
        v: v,
        r: r,
        s: s
      })
    });
  }

  function _borrow(
    address vault,
    address tokenContract,
    uint256 tokenId,
    ILienToken.Details memory details,
    uint256 amount
  ) internal returns (ILienToken.Stack[] memory stack) {
    IAstariaRouter.Commitment[]
      memory cs = new IAstariaRouter.Commitment[](1);
    cs[0] = _termsNoFfi(
      vault,
      strategistOnePK,
      tokenContract,
      tokenId,
      details,
      amount,
      new ILienToken.Stack[](0)
    );
    ERC721(tokenContract).setApprovalForAll(address(ASTARIA_ROUTER), true);
    COLLATERAL_TOKEN.setApprovalForAll(address(ASTARIA_ROUTER), true);
    (, stack) = ASTARIA_ROUTER.commitToLiens(cs);
  }

  /// claim C-01: a lien refinanced (bought out) INTO a PublicVault is never registered with the buying
  /// vault (no slope, no liensOpenForEpoch). Over time the vault processes the lien's epoch as if no loan
  /// were open, and the borrower can never repay in full nor can anyone liquidate: both paths decrement
  /// liensOpenForEpoch of the buying vault and revert on underflow. Collateral and the vault's principal
  /// are locked.
  function testC01_buyoutIntoPublicVault_lienUnregistered_repayAndLiquidateRevert()
    public
  {
    TestNFT nft = new TestNFT(1);
    address tokenContract = address(nft);
    uint256 tokenId = 0;

    address vaultA = _createPublicVault({
      strategist: strategistOne,
      delegate: strategistTwo,
      epochLength: 14 days
    });
    _lendToVault(Lender({addr: address(1), amountToLend: 50 ether}), vaultA);

    ILienToken.Stack[] memory stack = _borrow(
      vaultA,
      tokenContract,
      tokenId,
      standardLienDetails,
      10 ether
    );

    vm.warp(block.timestamp + 3 days);

    // refinance into another PublicVault (B), as the borrower (collateral holder)
    address vaultB = _createPublicVault({
      strategist: strategistOne,
      delegate: strategistTwo,
      epochLength: 14 days
    });
    _lendToVault(Lender({addr: address(2), amountToLend: 50 ether}), vaultB);

    IAstariaRouter.Commitment memory refi = _termsNoFfi(
      vaultB,
      strategistOnePK,
      tokenContract,
      tokenId,
      refinanceLienDetails,
      10 ether,
      stack
    );
    uint256 bBalBefore = WETH9.balanceOf(vaultB);
    (ILienToken.Stack[] memory newStack, ) = VaultImplementation(vaultB)
      .buyoutLien(stack, uint8(0), refi);

    // vault B paid the buyout and now owns the lien...
    assertLt(WETH9.balanceOf(vaultB), bBalBefore, "B paid buyout");
    assertEq(LIEN_TOKEN.ownerOf(newStack[0].point.lienId), vaultB);
    // ...but its books never registered it: slope stays 0 (no interest is ever accrued to LPs)
    assertEq(PublicVault(vaultB).getSlope(), 0, "slope not updated");

    // B's lien ends in B's epoch 1; B's epochs 0 and 1 can be processed while the loan is open/unresolved
    uint64 lienEpoch = PublicVault(vaultB).getLienEpoch(newStack[0].point.end);
    assertEq(lienEpoch, 1);

    // full repayment by the borrower reverts (liensOpenForEpoch underflow in the buying vault)
    uint256 owed = LIEN_TOKEN.getOwed(newStack[0]);
    address payer = address(0xBEEF);
    vm.deal(payer, owed * 2);
    vm.startPrank(payer);
    WETH9.deposit{value: owed * 2}();
    WETH9.approve(address(TRANSFER_PROXY), owed * 2);
    vm.expectRevert(stdError.arithmeticError);
    LIEN_TOKEN.makePayment(
      newStack[0].lien.collateralId,
      newStack,
      uint8(0),
      owed * 2
    );
    vm.stopPrank();

    // after the lien expires, liquidation reverts as well -> collateral is stuck forever
    vm.warp(newStack[0].point.end);
    vm.expectRevert(stdError.arithmeticError);
    ASTARIA_ROUTER.liquidate(newStack, uint8(0));

    // meanwhile B advances epochs 0 and 1 as if no loan were outstanding
    vm.warp(PublicVault(vaultB).getEpochEnd(0) + 1);
    PublicVault(vaultB).processEpoch();
    vm.warp(PublicVault(vaultB).getEpochEnd(1) + 1);
    PublicVault(vaultB).processEpoch();
    assertEq(PublicVault(vaultB).getCurrentEpoch(), 2);
  }

  /// claim C-02: WithdrawProxy.claim scales the 1e18 withdrawRatio by 10**asset.decimals(). For a non-18
  /// decimals asset any asset balance in the proxy (auction proceeds, or a 1-unit donation by anyone)
  /// underflows `balance -= transferAmount`, the transfer reverts, and since processEpoch must claim the
  /// previous proxy, the vault can never advance its epoch again; withdrawers of that epoch are locked
  /// (redeem blocked by NOT_CLAIMED).
  function testC02_claimDecimals_blocksEpochForever() public {
    MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
    vm.startPrank(strategistOne);
    address vault = ASTARIA_ROUTER.newPublicVault(
      14 days,
      strategistTwo,
      address(usdc),
      0,
      false,
      new address[](0),
      0
    );
    vm.stopPrank();

    address lp = address(1);
    usdc.mint(lp, 100e6);
    vm.startPrank(lp);
    usdc.approve(vault, type(uint256).max);
    PublicVault(vault).deposit(100e6, lp);
    vm.stopPrank();

    TestNFT nft = new TestNFT(1);
    ILienToken.Details memory d = ILienToken.Details({
      maxAmount: 50e6,
      rate: (uint256(1e16) * 150) / (365 days),
      duration: 13 days,
      maxPotentialDebt: 0,
      liquidationInitialAsk: 500e6
    });
    ILienToken.Stack[] memory stack = _borrow(vault, address(nft), 0, d, 10e6);

    // LP signals withdrawal of half the shares for epoch 0
    vm.startPrank(lp);
    PublicVault(vault).redeem(PublicVault(vault).balanceOf(lp) / 2, lp, lp);
    vm.stopPrank();
    WithdrawProxy wp0 = PublicVault(vault).getWithdrawProxy(0);

    // lien expires near the epoch boundary and is liquidated -> proxy 0 tracks the auction
    vm.warp(stack[0].point.end);
    ASTARIA_ROUTER.liquidate(stack, uint8(0));
    assertGt(wp0.getFinalAuctionEnd(), 0);

    vm.warp(PublicVault(vault).getEpochEnd(0) + 1);
    PublicVault(vault).processEpoch();
    PublicVault(vault).transferWithdrawReserve();
    assertGt(wp0.getWithdrawRatio(), 0);

    // any asset in the proxy beyond the reserve (auction proceeds; here a 1-unit transfer by anyone)
    usdc.mint(address(0xBAD), 1);
    vm.prank(address(0xBAD));
    usdc.transfer(address(wp0), 1);

    vm.warp(PublicVault(vault).getEpochEnd(1) + 1);
    assertGe(block.timestamp, wp0.getFinalAuctionEnd());

    vm.expectRevert(bytes("TRANSFER_FAILED"));
    wp0.claim();
    vm.expectRevert(bytes("TRANSFER_FAILED"));
    PublicVault(vault).processEpoch();
    // withdrawer of epoch 0 cannot redeem
    uint256 lpShares = wp0.balanceOf(lp);
    vm.prank(lp);
    vm.expectRevert(
      abi.encodeWithSelector(
        WithdrawProxy.InvalidState.selector,
        WithdrawProxy.InvalidStates.NOT_CLAIMED
      )
    );
    wp0.redeem(lpShares, lp, lp);
    assertEq(PublicVault(vault).getCurrentEpoch(), 1);
  }
}
