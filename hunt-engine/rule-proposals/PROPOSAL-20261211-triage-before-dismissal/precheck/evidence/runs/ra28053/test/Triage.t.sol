// SPDX-License-Identifier: BUSL-1.1
pragma solidity =0.8.17;

import "../../src/test/TestHelpers.t.sol";
import {MockERC20} from "solmate/test/utils/mocks/MockERC20.sol";
import {IVaultImplementation} from "core/interfaces/IVaultImplementation.sol";
import {IFlashAction} from "core/interfaces/IFlashAction.sol";
import {ClaimFees} from "core/actions/UNIV3/ClaimFees.sol";
import {MockPM} from "./TriageMocks.sol";

contract TriageTest is TestHelpers {
  using CollateralLookup for address;

  uint256 constant RATE = (uint256(1e16) * 150) / (365 days);

  // ---------------------------------------------------------------- helpers

  function _det(
    uint256 rate,
    uint256 duration,
    uint256 maxPD,
    uint256 ask
  ) internal pure returns (ILienToken.Details memory) {
    return
      ILienToken.Details({
        maxAmount: 1000 ether,
        rate: rate,
        duration: duration,
        maxPotentialDebt: maxPD,
        liquidationInitialAsk: ask
      });
  }

  function _terms(
    address vault,
    uint256 pk,
    address tc,
    uint256 tid,
    ILienToken.Details memory d,
    uint256 amount,
    ILienToken.Stack[] memory stack
  ) internal returns (IAstariaRouter.Commitment memory c) {
    c.tokenContract = tc;
    c.tokenId = tid;
    c.lienRequest.nlrDetails = abi.encode(
      IUniqueValidator.Details({
        version: uint8(1),
        token: tc,
        tokenId: tid,
        borrower: address(0),
        lien: d
      })
    );
    c.lienRequest.merkle.root = keccak256(c.lienRequest.nlrDetails);
    c.lienRequest.merkle.proof = new bytes32[](0);
    c.lienRequest.strategy = IAstariaRouter.StrategyDetailsParam({
      version: uint8(0),
      deadline: block.timestamp + 10 days,
      vault: vault
    });
    c.lienRequest.stack = stack;
    c.lienRequest.amount = amount;
    _sign(c, pk);
  }

  function _sign(IAstariaRouter.Commitment memory c, uint256 pk) internal {
    (uint8 v, bytes32 r, bytes32 s) = vm.sign(
      pk,
      keccak256(
        _generateEncodedStrategyData(
          c.lienRequest.strategy.vault,
          c.lienRequest.strategy.deadline,
          c.lienRequest.merkle.root
        )
      )
    );
    c.lienRequest.v = v;
    c.lienRequest.r = r;
    c.lienRequest.s = s;
  }

  function _borrow(
    address vault,
    address tc,
    uint256 tid,
    ILienToken.Details memory d,
    uint256 amount,
    ILienToken.Stack[] memory stack
  ) internal returns (ILienToken.Stack[] memory ns) {
    IAstariaRouter.Commitment[] memory cs = new IAstariaRouter.Commitment[](1);
    cs[0] = _terms(vault, strategistOnePK, tc, tid, d, amount, stack);
    ERC721(tc).setApprovalForAll(address(ASTARIA_ROUTER), true);
    COLLATERAL_TOKEN.setApprovalForAll(address(ASTARIA_ROUTER), true);
    (, ns) = ASTARIA_ROUTER.commitToLiens(cs);
  }

  function _nft(uint256 id) internal returns (address) {
    TestNFT nft = new TestNFT(0);
    _mintNoDepositApproveRouter(address(nft), id);
    return address(nft);
  }

  function _pv(uint256 fee) internal returns (address v) {
    vm.prank(strategistOne);
    v = ASTARIA_ROUTER.newPublicVault(
      14 days,
      strategistTwo,
      address(WETH9),
      fee,
      false,
      new address[](0),
      0
    );
  }

  function _pvToken(address token) internal returns (address v) {
    vm.prank(strategistOne);
    v = ASTARIA_ROUTER.newPublicVault(
      14 days,
      strategistTwo,
      token,
      0,
      false,
      new address[](0),
      0
    );
  }

  function _dep(
    MockERC20 t,
    address v,
    address who,
    uint256 amt
  ) internal {
    t.mint(who, amt);
    vm.startPrank(who);
    t.approve(v, amt);
    PublicVault(v).deposit(amt, who);
    vm.stopPrank();
  }

  function _empty() internal pure returns (ILienToken.Stack[] memory) {
    return new ILienToken.Stack[](0);
  }

  // ------------------------------------------- r585f70-s08 / ra28053-s01
  // Strategist fee charged on all accrued interest by a 1-wei payment; the loan then
  // defaults and the vault never receives that interest, but the fee shares stay.
  function testStrategistFeeOnUnpaidInterest() public {
    address v = _pv(1000); // VAULT_FEE 1000/10000 = 10%
    _lendToVault(Lender({addr: address(11), amountToLend: 50 ether}), v);
    address nft = _nft(1);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      1,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    skip(9 days);
    uint256 supplyBefore = PublicVault(v).totalSupply();
    st = _pay(st, 0, 1, address(77)); // 1 wei paid by anyone (e.g. the strategist)
    uint256 feeShares = PublicVault(v).totalSupply() - supplyBefore;
    emit log_named_uint("fee shares minted on a 1 wei payment", feeShares);
    assertGt(feeShares, 0.03 ether);

    // control: the vault really received 1 wei
    assertEq(WETH9.balanceOf(v), 40 ether + 1);

    // loan defaults, auction gets no bids
    skip(1 days + 1);
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    vm.warp(o.endTime);
    COLLATERAL_TOKEN.liquidatorNFTClaim(o);

    // vault holds 40 ether + 1 wei and no loans: LP should own all of it
    uint256 ta = PublicVault(v).totalAssets();
    emit log_named_uint("totalAssets", ta);
    uint256 lpValue = PublicVault(v).convertToAssets(50 ether);
    uint256 stratValue = PublicVault(v).convertToAssets(feeShares);
    emit log_named_uint("LP value", lpValue);
    emit log_named_uint("strategist value (fee on interest never paid)", stratValue);
    assertGt(stratValue, 0.02 ether);
    assertLt(lpValue + 0.02 ether, WETH9.balanceOf(v));
  }

  // ------------------------------------------------------- buyout helpers
  function _privateLien(address nft, uint256 id, uint256 amount, uint256 dur)
    internal
    returns (ILienToken.Stack[] memory st)
  {
    address pvt = _createPrivateVault(strategistOne, strategistTwo);
    _lendToPrivateVault(
      Lender({addr: strategistOne, amountToLend: 200 ether}),
      pvt
    );
    st = _borrow(pvt, nft, id, _det(RATE, dur, 0, 500 ether), amount, _empty());
  }

  // ------------------------------------------------------------ r585f70-s10
  // buyoutLien does not run transferWithdrawReserve first: it lends out cash owed to
  // the withdrawing LP, which then stays short and processEpoch is blocked.
  function testBuyoutSpendsWithdrawReserve() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(21), amountToLend: 50 ether}), v);
    _lendToVault(Lender({addr: address(22), amountToLend: 50 ether}), v);
    address nft = _nft(2);
    ILienToken.Stack[] memory st = _privateLien(nft, 2, 60 ether, 30 days);

    _signalWithdraw(address(21), v);
    _warpToEpochEnd(v);
    PublicVault(v).processEpoch();
    uint256 reserve = PublicVault(v).getWithdrawReserve();
    emit log_named_uint("withdrawReserve after processEpoch", reserve);
    assertEq(reserve, 50 ether);
    assertEq(WETH9.balanceOf(v), 100 ether);

    // borrower refinances into v with the strategist's signed terms
    IAstariaRouter.Commitment memory c = _terms(
      v,
      strategistOnePK,
      nft,
      2,
      _det(RATE / 2, 30 days, 1000 ether, 500 ether),
      0,
      st
    );
    PublicVault(v).buyoutLien(st, 0, c);
    emit log_named_uint("vault cash after buyout", WETH9.balanceOf(v));

    PublicVault(v).transferWithdrawReserve();
    WithdrawProxy wp = PublicVault(v).getWithdrawProxy(0);
    emit log_named_uint("withdraw proxy funded", WETH9.balanceOf(address(wp)));
    assertLt(WETH9.balanceOf(address(wp)), 40 ether);
    assertGt(PublicVault(v).getWithdrawReserve(), 10 ether);

    // the epoch cannot be processed: withdrawing LP's funds are lent out
    _warpToEpochEnd(v);
    vm.expectRevert(
      abi.encodeWithSelector(
        IPublicVault.InvalidState.selector,
        IPublicVault.InvalidStates.WITHDRAW_RESERVE_NOT_ZERO
      )
    );
    PublicVault(v).processEpoch();
  }

  // ------------------------------------------------------------ ra28053-s07
  // buyoutLien caller restriction: an outsider cannot trigger it.
  function testBuyoutOutsiderReverts() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(21), amountToLend: 100 ether}), v);
    address nft = _nft(3);
    ILienToken.Stack[] memory st = _privateLien(nft, 3, 60 ether, 20 days);
    skip(1 days);
    IAstariaRouter.Commitment memory c = _terms(
      v,
      strategistOnePK,
      nft,
      3,
      _det(RATE / 2, 30 days, 1000 ether, 500 ether),
      0,
      st
    );
    vm.prank(address(0xBEEF));
    vm.expectRevert(
      abi.encodeWithSelector(
        IVaultImplementation.InvalidRequest.selector,
        IVaultImplementation.InvalidRequestReason.NO_AUTHORITY
      )
    );
    PublicVault(v).buyoutLien(st, 0, c);
    // the collateral owner can
    PublicVault(v).buyoutLien(st, 0, c);
  }

  // ------------------------------------------------------------ rdcd490-s08
  // Partial payment on a lien bought out into a PublicVault wraps the uint48 slope.
  function testBuyoutPartialPaymentWrapsSlope() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(21), amountToLend: 100 ether}), v);
    address nft = _nft(4);
    ILienToken.Stack[] memory st = _privateLien(nft, 4, 60 ether, 20 days);
    skip(1 days);
    IAstariaRouter.Commitment memory c = _terms(
      v,
      strategistOnePK,
      nft,
      4,
      _det(RATE / 2, 30 days, 1000 ether, 500 ether),
      0,
      st
    );
    (ILienToken.Stack[] memory ns, ) = PublicVault(v).buyoutLien(st, 0, c);
    assertEq(PublicVault(v).getSlope(), 0, "slope not raised by buyout");
    uint256 taBefore = PublicVault(v).totalAssets();
    _pay(ns, 0, 1 ether, address(78));
    uint256 slope = PublicVault(v).getSlope();
    emit log_named_uint("slope after partial payment", slope);
    assertGt(slope, 2**47);
    skip(1 days);
    uint256 taAfter = PublicVault(v).totalAssets();
    emit log_named_uint("totalAssets before", taBefore);
    emit log_named_uint("totalAssets 1 day later", taAfter);
    assertGt(taAfter, taBefore + 20 ether);
    // a new depositor gets far fewer shares than a fair price would give
    uint256 shares = PublicVault(v).previewDeposit(10 ether);
    assertLt(shares, 9 ether);
  }

  // --------------------------------------- rdcd490-s04 / s05, ra8ecfc-s03
  function testPauseAndShutdownLeaveExitsOpen() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 50 ether}), v);
    address nft = _nft(5);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      5,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    vm.prank(strategistOne);
    PublicVault(v).shutdown();
    ASTARIA_ROUTER.__emergencyPause();

    // deposits blocked
    vm.deal(address(32), 1 ether);
    vm.startPrank(address(32));
    WETH9.deposit{value: 1 ether}();
    WETH9.approve(v, 1 ether);
    vm.expectRevert();
    PublicVault(v).deposit(1 ether, address(32));
    vm.stopPrank();

    // exits still work
    _signalWithdraw(address(31), v);
    st = _pay(st, 0, 1 ether, address(33));
    skip(10 days);
    ASTARIA_ROUTER.liquidate(st, 0);
    _warpToEpochEnd(v);
    PublicVault(v).processEpoch();
    PublicVault(v).transferWithdrawReserve();
    WithdrawProxy wp = PublicVault(v).getWithdrawProxy(0);
    assertGt(WETH9.balanceOf(address(wp)), 0);
  }

  // ------------------------------------------------------------ r585f70-s13
  function testClearingHouseStubsHaveNoEffect() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 50 ether}), v);
    address nft = _nft(6);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      6,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    skip(10 days);
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    uint256 cid = nft.computeId(6);
    ClearingHouse ch = COLLATERAL_TOKEN.getClearingHouse(cid);
    bytes32 stateBefore = LIEN_TOKEN.getCollateralState(cid);
    vm.startPrank(address(0xBAD));
    ch.setApprovalForAll(address(0xBAD), true);
    ch.safeBatchTransferFrom(
      address(ch),
      address(0xBAD),
      new uint256[](1),
      new uint256[](1),
      ""
    );
    vm.stopPrank();
    assertEq(LIEN_TOKEN.getCollateralState(cid), stateBefore);
    assertEq(ERC721(nft).ownerOf(6), address(ch));
    assertEq(WETH9.balanceOf(address(0xBAD)), 0);
    // auction still settles normally
    _bid(Bidder(bidder, bidderPK), o, 50 ether);
    assertEq(ERC721(nft).ownerOf(6), bidder);
  }

  // ------------------------------------------------------------ r585f70-s05
  function testPreviewWithdrawEmptyVault() public {
    address v = _pv(0);
    assertEq(PublicVault(v).previewWithdraw(1 ether), 10e18);
    vm.expectRevert();
    PublicVault(v).withdraw(1 ether, address(this), address(this));
  }

  // ------------------------------------------------------------ r585f70-s07
  function testIsValidRefinanceRevertsInsteadOfFalse() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 50 ether}), v);
    address nft = _nft(7);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      7,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    ILienToken.Lien memory nl = st[0].lien;
    nl.details.duration = 1 days; // new end before old end, same rate
    vm.expectRevert(stdError.arithmeticError);
    ASTARIA_ROUTER.isValidRefinance(nl, 0, st);
    // same terms but end later -> returns false/true normally
    nl.details.duration = 11 days;
    assertFalse(ASTARIA_ROUTER.isValidRefinance(nl, 0, st)); // 1 day increase < minDurationIncrease
  }

  // ------------------------------------------------------------ r585f70-s03
  function testAuctionStartPriceUsesStack0() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 100 ether}), v);
    address nft = _nft(8);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      8,
      _det(RATE, 10 days, 0, 100 ether),
      20 ether,
      _empty()
    );
    st = _borrow(v, nft, 8, _det(RATE, 10 days, 100 ether, 600 ether), 20 ether, st);
    assertEq(st.length, 2);
    skip(9 days);
    uint256 owed = uint256(LIEN_TOKEN.getOwed(st[0])) +
      uint256(LIEN_TOKEN.getOwed(st[1]));
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0); // owner may liquidate
    uint256 start = o.consideration[0].startAmount;
    emit log_named_uint("auction start (consideration 0)", start);
    emit log_named_uint("consideration items", o.consideration.length);
    emit log_named_uint("total owed", owed);
    assertEq(start, 100 ether); // from stack[0]'s ask, not stack[1]'s 600
    assertGt(start, owed); // start still above the whole debt
  }

  // ------------------------------------------------------------ r585f70-s06
  function testSetDelegateNotAllowListed() public {
    address[] memory al = new address[](1);
    al[0] = strategistOne;
    vm.prank(strategistOne);
    address v = ASTARIA_ROUTER.newPublicVault(
      14 days,
      strategistTwo,
      address(WETH9),
      0,
      true,
      al,
      0
    );
    address d = address(0xD1);
    vm.prank(strategistOne);
    PublicVault(v).setDelegate(d);
    vm.deal(d, 2 ether);
    vm.startPrank(d);
    WETH9.deposit{value: 2 ether}();
    WETH9.approve(v, 2 ether);
    vm.expectRevert();
    PublicVault(v).deposit(1 ether, d);
    vm.stopPrank();
    vm.prank(strategistOne);
    PublicVault(v).modifyAllowList(d, true);
    vm.prank(d);
    PublicVault(v).deposit(1 ether, d);
  }

  // ------------------------------------------------------------ rdcd490-s03
  function testCommitWhenVaultLagsSeveralEpochs() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 100 ether}), v);
    vm.warp(block.timestamp + 3 * 14 days + 1);
    address nft = _nft(9);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      9,
      _det(RATE, 20 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    assertEq(PublicVault(v).getCurrentEpoch(), 1); // only one epoch processed
    uint64 lienEpoch = PublicVault(v).getLienEpoch(uint64(st[0].point.end));
    assertGe(lienEpoch, 3);
    PublicVault(v).processEpoch();
    PublicVault(v).processEpoch();
    assertEq(PublicVault(v).getCurrentEpoch(), 3);
    // value intact
    assertGe(PublicVault(v).totalAssets(), 100 ether);
    skip(1 days);
    _pay(st, 0, 20 ether, address(55));
    assertGt(PublicVault(v).totalAssets(), 100 ether);
  }

  // ------------------------------------------------------------ rdcd490-d02
  // Non-boundary liquidation with no bids: the auction ends at the epoch end, processEpoch
  // runs first on the inflated yIntercept, and the exiting LP takes the loss-free share.
  function testExitBeforeNoBidLossBooked() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(41), amountToLend: 50 ether}), v);
    _lendToVault(Lender({addr: address(42), amountToLend: 50 ether}), v);
    address nft = _nft(10);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      10,
      _det(RATE, 5 days, 0, 500 ether),
      20 ether,
      _empty()
    );
    _signalWithdraw(address(41), v);
    uint256 epochEnd = PublicVault(v).getEpochEnd(0);
    vm.warp(epochEnd - 3 days); // timeToEnd == maxAuctionWindow -> not "near boundary"
    vm.prank(address(41));
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    assertEq(o.endTime, epochEnd);
    WithdrawProxy wp = PublicVault(v).getWithdrawProxy(0);
    assertEq(wp.getFinalAuctionEnd(), 0);

    vm.warp(epochEnd);
    PublicVault(v).processEpoch(); // same timestamp, before the NFT claim
    PublicVault(v).transferWithdrawReserve();
    COLLATERAL_TOKEN.liquidatorNFTClaim(o); // books the 20+ ether loss now

    vm.prank(address(41));
    uint256 got = wp.redeem(wp.balanceOf(address(41)), address(41), address(41));
    uint256 lp2 = PublicVault(v).convertToAssets(PublicVault(v).balanceOf(address(42)));
    emit log_named_uint("exiting LP received", got);
    emit log_named_uint("remaining LP value", lp2);
    emit log_named_uint("vault cash", WETH9.balanceOf(v));
    // total real value is 80 ether; fair split is 40/40
    assertGt(got, 49 ether);
    assertLt(lp2, 31 ether);
  }

  // ------------------------------------------------------------ ra8ecfc-s01
  function testFullWithdrawProcessEpochNeedsAccrue() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(51), amountToLend: 50 ether}), v);
    address nft = _nft(11);
    _borrow(v, nft, 11, _det(RATE, 20 days, 0, 500 ether), 10 ether, _empty());
    skip(1 days);
    _signalWithdraw(address(51), v);
    _warpToEpochEnd(v);
    vm.expectRevert(stdError.arithmeticError);
    PublicVault(v).processEpoch();
    PublicVault(v).accrue();
    PublicVault(v).processEpoch();
    assertEq(PublicVault(v).getCurrentEpoch(), 1);
  }

  // ------------------------------------------------------------ ra28053-s03
  function testZeroDecimalAssetCannotDeposit() public {
    MockERC20 t0 = new MockERC20("Z", "Z", 0);
    address v = _pvToken(address(t0));
    t0.mint(address(61), 1000);
    vm.startPrank(address(61));
    t0.approve(v, 1000);
    vm.expectRevert(stdError.arithmeticError);
    PublicVault(v).deposit(1000, address(61));
    vm.stopPrank();
    assertEq(t0.balanceOf(address(61)), 1000); // nothing taken
  }

  // ------------------------------------------------------------ ra28053-s04
  function testDecimalsHardcoded18() public {
    MockERC20 t6 = new MockERC20("S", "S", 6);
    address v = _pvToken(address(t6));
    _dep(t6, v, address(62), 50e6);
    assertEq(PublicVault(v).decimals(), 18);
    assertEq(PublicVault(v).balanceOf(address(62)), 50e6);
    assertEq(PublicVault(v).convertToAssets(50e6), 50e6); // value intact
  }

  // ------------------------------------------------------------ ra28053-s08
  function _sixDecBoundaryNoBid(MockERC20 t6)
    internal
    returns (address v, WithdrawProxy wp)
  {
    v = _pvToken(address(t6));
    _dep(t6, v, address(71), 50e6);
    _dep(t6, v, address(72), 50e6);
    address nft = _nft(12);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      12,
      _det(RATE, 13 days, 0, 500e6),
      10e6,
      _empty()
    );
    _signalWithdraw(address(71), v);
    vm.warp(st[0].point.end);
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    wp = PublicVault(v).getWithdrawProxy(0);
    assertGt(wp.getFinalAuctionEnd(), 0, "boundary liquidation");
    vm.warp(o.endTime);
    COLLATERAL_TOKEN.liquidatorNFTClaim(o);
    PublicVault(v).processEpoch();
    PublicVault(v).transferWithdrawReserve();
  }

  function testSixDecimalClaimControl() public {
    MockERC20 t6 = new MockERC20("S", "S", 6);
    (address v, WithdrawProxy wp) = _sixDecBoundaryNoBid(t6);
    wp.claim(); // no stray balance -> works
    assertEq(wp.getFinalAuctionEnd(), 0);
    v;
  }

  function testSixDecimalClaimDonationBricks() public {
    MockERC20 t6 = new MockERC20("S", "S", 6);
    (address v, WithdrawProxy wp) = _sixDecBoundaryNoBid(t6);
    t6.mint(address(wp), 1); // 1 unit donation by anyone
    vm.expectRevert();
    wp.claim();
    _warpToEpochEnd(v);
    vm.expectRevert();
    PublicVault(v).processEpoch(); // vault cannot advance any more
  }

  // ------------------------------------------------------------ ra28053-s09
  function testExecutePastAuctionEndReverts() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 50 ether}), v);
    address nft = _nft(13);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      13,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    skip(10 days);
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    ClearingHouse ch = COLLATERAL_TOKEN.getClearingHouse(nft.computeId(13));
    vm.warp(o.endTime + 1 days);
    vm.deal(address(this), 1000 ether);
    WETH9.deposit{value: 1000 ether}();
    WETH9.transfer(address(ch), 1000 ether);
    vm.expectRevert();
    ch.safeTransferFrom(
      address(0),
      address(this),
      uint256(uint160(address(WETH9))),
      0,
      ""
    );
  }

  // ------------------------------------------------------------ ra28053-s06
  function testLiquidatorFeeOnWholeOverbid() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(31), amountToLend: 50 ether}), v);
    address nft = _nft(14);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      14,
      _det(RATE, 10 days, 0, 500 ether),
      10 ether,
      _empty()
    );
    skip(10 days);
    vm.prank(address(0x1D));
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    uint256 before = WETH9.balanceOf(address(this));
    _bid(Bidder(bidder, bidderPK), o, 500 ether);
    uint256 fee = WETH9.balanceOf(address(0x1D));
    emit log_named_uint("liquidator fee", fee);
    emit log_named_uint("borrower surplus", WETH9.balanceOf(address(this)) - before);
    assertGe(fee, 64 ether); // 13% of the whole 500 sale
  }

  // ------------------------------------------------------------ ra8ecfc-s07
  // The collateral owner liquidates his own healthy lien, collects the 13% liquidator
  // fee, buys the NFT back through another address and clears the debt for less than owed.
  function testOwnerLiquidatesHealthyLienAndUnderpays() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(81), amountToLend: 100 ether}), v);
    address nft = _nft(15);
    uint256 b0 = WETH9.balanceOf(address(this));
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      15,
      _det(RATE, 10 days, 0, 500 ether),
      50 ether,
      _empty()
    );
    assertEq(WETH9.balanceOf(address(this)) - b0, 50 ether);
    assertLt(block.timestamp, st[0].point.end); // healthy
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0); // as CT owner
    _bid(Bidder(bidder, bidderPK), o, 52 ether); // borrower's second address
    uint256 bidderSpent = 2 * 52 ether - WETH9.balanceOf(bidder);
    uint256 borrowerGot = WETH9.balanceOf(address(this)) - b0; // loan + liquidator fee
    emit log_named_uint("bidder spent", bidderSpent);
    emit log_named_uint("borrower received (loan + fee)", borrowerGot);
    emit log_named_uint("vault totalAssets", PublicVault(v).totalAssets());
    emit log_named_uint("vault cash", WETH9.balanceOf(v));
    assertEq(ERC721(nft).ownerOf(15), bidder); // borrower side has the NFT back
    assertGt(borrowerGot, bidderSpent); // borrower side is net positive
    assertLt(WETH9.balanceOf(v), 96 ether); // vault lost > 4 ether principal
    assertLt(PublicVault(v).totalAssets(), 96 ether);
  }

  // ------------------------------------------------------------ ra28053-d01
  function testWithdrawProxyPayeeAccounting() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(91), amountToLend: 50 ether}), v);
    _lendToVault(Lender({addr: address(92), amountToLend: 50 ether}), v);
    address nft = _nft(16);
    ILienToken.Stack[] memory st = _borrow(
      v,
      nft,
      16,
      _det(RATE, 13 days, 0, 500 ether),
      50 ether,
      _empty()
    );
    _signalWithdraw(address(91), v);
    vm.warp(st[0].point.end);
    vm.prank(address(0x1D));
    OrderParameters memory o = ASTARIA_ROUTER.liquidate(st, 0);
    WithdrawProxy wp = PublicVault(v).getWithdrawProxy(0);
    assertGt(wp.getFinalAuctionEnd(), 0);
    _bid(Bidder(bidder, bidderPK), o, 30 ether);
    vm.warp(wp.getFinalAuctionEnd());
    PublicVault(v).processEpoch();
    PublicVault(v).transferWithdrawReserve();
    wp.claim();
    uint256 cash = WETH9.balanceOf(v);
    uint256 book = PublicVault(v).totalAssets();
    emit log_named_uint("vault cash", cash);
    emit log_named_uint("vault book", book);
    assertApproxEqAbs(book, cash, 10);
    vm.prank(address(91));
    uint256 got = wp.redeem(wp.balanceOf(address(91)), address(91), address(91));
    uint256 lp2 = PublicVault(v).convertToAssets(PublicVault(v).balanceOf(address(92)));
    emit log_named_uint("LP1", got);
    emit log_named_uint("LP2", lp2);
    assertApproxEqAbs(got, lp2, 1e6);
  }

  // ------------------------------------------------------------ ra8ecfc-s05
  // transferWithdrawReserve drains the current epoch's WithdrawProxy into the previous
  // one; the later claim of the drained proxy books the drained amount as a loss again.
  function testDrainDoubleCountsLoss() public {
    address v = _pv(0);
    _lendToVault(Lender({addr: address(101), amountToLend: 50 ether}), v);
    _lendToVault(Lender({addr: address(102), amountToLend: 50 ether}), v);
    address nftA = _nft(17);
    address nftB = _nft(18);
    ILienToken.Stack[] memory stA = _borrow(
      v,
      nftA,
      17,
      _det(RATE, 30 days, 0, 110 ether),
      90 ether,
      _empty()
    );
    ILienToken.Stack[] memory stB = _borrow(
      v,
      nftB,
      18,
      _det(RATE, 27 days, 0, 12 ether),
      10 ether,
      _empty()
    );
    assertEq(WETH9.balanceOf(v), 0);
    uint256 epoch1End = PublicVault(v).getEpochEnd(1);
    assertEq(uint256(stA[0].point.end), epoch1End);

    _signalWithdraw(address(101), v);
    _warpToEpochEnd(v);
    PublicVault(v).processEpoch();
    emit log_named_uint("reserve owed to epoch-0 proxy", PublicVault(v).getWithdrawReserve());

    // lien B liquidated near the epoch-1 boundary, sold at once
    vm.warp(stB[0].point.end);
    vm.prank(address(0x1D));
    OrderParameters memory oB = ASTARIA_ROUTER.liquidate(stB, 0);
    WithdrawProxy wp1 = PublicVault(v).getWithdrawProxy(1);
    assertTrue(address(wp1) != address(0));
    _bid(Bidder(bidder, bidderPK), oB, 12 ether);

    // epoch 1 over: lien A expired, cannot be repaid; reserve still owed
    vm.warp(epoch1End);
    PublicVault(v).transferWithdrawReserve();
    vm.prank(address(0x1D));
    OrderParameters memory oA = ASTARIA_ROUTER.liquidate(stA, 0);
    _bid(Bidder(bidderTwo, bidderTwoPK), oA, 110 ether);
    PublicVault(v).transferWithdrawReserve();
    assertEq(PublicVault(v).getWithdrawReserve(), 0);
    emit log_named_uint(
      "drained from epoch-1 proxy into epoch-0 proxy",
      WETH9.balanceOf(address(PublicVault(v).getWithdrawProxy(0)))
    );

    PublicVault(v).processEpoch();
    vm.warp(wp1.getFinalAuctionEnd());
    wp1.claim();
    _drainAsserts(v);
  }

  function _drainAsserts(address v) internal {
    uint256 cash = WETH9.balanceOf(v);
    uint256 book = PublicVault(v).totalAssets();
    emit log_named_uint("vault cash (all owned by LP2)", cash);
    emit log_named_uint("vault book (totalAssets)", book);
    emit log_named_uint(
      "LP2 share value",
      PublicVault(v).convertToAssets(PublicVault(v).balanceOf(address(102)))
    );
    assertEq(PublicVault(v).totalSupply(), PublicVault(v).balanceOf(address(102)));
    assertGt(cash, book + 40 ether);
  }

  // ------------------------------------------------------------ rdcd490-s06
  function testClaimFeesOutsiderCannotCollect() public {
    MockPM pm = new MockPM();
    ClaimFees cf = new ClaimFees(address(pm));
    pm.mint(address(0xA11CE), 1);
    vm.prank(address(0xBAD));
    vm.expectRevert("Not approved");
    cf.onFlashAction(
      IFlashAction.Underlying({
        returnTarget: address(0xBAD),
        token: address(pm),
        tokenId: 1
      }),
      abi.encode(address(0xBAD))
    );
    assertEq(pm.ownerOf(1), address(0xA11CE));
  }
}
