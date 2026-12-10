// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../B/BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {Errors as OErrors} from "src/curators/lib/Errors.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";

/// MOCK of the EXTERNAL Pyth contract with real-Pyth payment semantics (accepts msg.value >= fee) and a fee
/// that Pyth governance may change at any time (here: every block in the test).
contract PythRealFeeR2 {
    PythStructs.Price internal _p;
    uint256 public feePerUpdate = 1 wei;
    function setFee(uint256 f) external { feePerUpdate = f; }
    function getPriceUnsafe(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getUpdateFee(bytes[] calldata data) external view returns (uint256) { return feePerUpdate * data.length; }
    function updatePriceFeeds(bytes[] calldata data) external payable {
        require(msg.value >= feePerUpdate * data.length, "InsufficientFee");
        for (uint256 i; i < data.length; i++) {
            PythStructs.Price memory q = abi.decode(data[i], (PythStructs.Price));
            if (q.publishTime > _p.publishTime) _p = q;
        }
    }
}

/// An ordinary user's own helper contract (no protocol privilege): reads the Pyth fee through
/// Covenant.previewMint and pays exactly that fee in the same transaction, refunding the rest.
contract UserPayExactRouter {
    Covenant immutable cov;
    constructor(Covenant c) { cov = c; }
    function mintPayingQuotedFee(MintParams memory m) external payable returns (uint256 a, uint256 z, uint256 feePaid) {
        ERC20(m.marketParams.baseToken).transferFrom(msg.sender, address(this), m.baseAmountIn);
        ERC20(m.marketParams.baseToken).approve(address(cov), m.baseAmountIn);
        m.msgValue = 0;
        (,,, uint128 fee,) = cov.previewMint(m);
        m.msgValue = fee;
        (a, z) = cov.mint{value: fee}(m);
        feePaid = fee;
        (bool ok,) = msg.sender.call{value: msg.value - fee}("");
        require(ok, "refund");
    }
}

/// Strengthening round 2, reviewer-B items (B-S06, B-S08, B-S10, B-S11, B-S13 / C-S08 / D-S06)
contract StrengthBR2 is BaseB {
    MarketParams p;
    MarketId id;

    function setUp() public {
        _deployCore(30);
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
        p = _params();
        id = cov.createMarket(p, "");
        _fund(alice, 100e18);
        _fund(bob, 100e18);
        _fund(eve, 100e18);
    }

    function _mp(MarketId mid, MarketParams memory mpar, address to, uint256 amt, bytes memory data, uint256 v)
        internal pure returns (MintParams memory)
    {
        return MintParams({marketId: mid, marketParams: mpar, baseAmountIn: amt, to: to, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: data, msgValue: v});
    }

    function _rp(MarketId mid, MarketParams memory mpar, address to, uint256 a, uint256 z) internal pure returns (RedeemParams memory) {
        return RedeemParams({marketId: mid, marketParams: mpar, aTokenAmountIn: a, zTokenAmountIn: z, to: to, minAmountOut: 0, data: "", msgValue: 0});
    }

    // ================================================================ B-S06
    /// The unchecked pair in CrossAdapter.updatePriceFeeds only lets a caller do what anyone can already do directly
    /// on Pyth: push signed updates and pay the fee. Same resulting quotes (both directions) whether the caller passes
    /// the real pair, an unrelated pair, or bypasses the adapter entirely; the adapter and both PythOracle legs hold 0 ETH.
    function test_BS06_unrelatedPairChangesNoQuoteStrandsNoEth() public {
        PythB pyth2 = new PythB();
        TokB m = new TokB("Mid", "MID", 18);
        PythOracle o1 = new PythOracle(address(pyth), address(weth), address(m), FEED, 15 minutes, 100);
        PythOracle o2 = new PythOracle(address(pyth2), address(m), address(usd), FEED, 15 minutes, 100);
        CrossAdapter x = new CrossAdapter(address(weth), address(m), address(usd), address(o1), address(o2));
        bytes[] memory legs = new bytes[](2);
        legs[0] = _pythData(1900e8, block.timestamp);
        legs[1] = _pythData(1.01e8, block.timestamp);

        uint256[6] memory qq;
        uint256 s = vm.snapshot();
        // (1) correct pair
        vm.prank(eve); x.updatePriceFeeds{value: 2}(address(weth), address(usd), abi.encode(legs));
        qq[0] = x.getQuote(1e18, address(weth), address(usd));
        qq[1] = x.getQuote(1919e18, address(usd), address(weth));
        vm.revertTo(s);
        // (2) unrelated pair (the claim)
        qq[2] = eve.balance;
        vm.prank(eve); x.updatePriceFeeds{value: 2}(address(0xdead), address(0xbeef), abi.encode(legs));
        assertEq(qq[2] - eve.balance, 2, "caller pays exactly the two 1-wei leg fees");
        qq[2] = x.getQuote(1e18, address(weth), address(usd));
        qq[3] = x.getQuote(1919e18, address(usd), address(weth));
        assertEq(address(x).balance + address(o1).balance + address(o2).balance, 0, "no ETH stranded in adapter or legs");
        assertEq(address(pyth).balance + address(pyth2).balance, 2, "fees reach Pyth");
        vm.revertTo(s);
        // (3) no adapter at all: the same signed updates pushed straight to Pyth by anyone
        vm.startPrank(eve);
        pyth.updatePriceFeeds{value: 1}(abi.decode(legs[0], (bytes[])));
        pyth2.updatePriceFeeds{value: 1}(abi.decode(legs[1], (bytes[])));
        vm.stopPrank();
        qq[4] = x.getQuote(1e18, address(weth), address(usd));
        qq[5] = x.getQuote(1919e18, address(usd), address(weth));
        emit log_named_uint("WETH->USD quote, correct pair / unrelated pair / direct Pyth", qq[0]);
        emit log_named_uint("USD->WETH quote of 1919 USD (all three)", qq[1]);
        assertEq(qq[0], 1919e18);
        assertEq(qq[1], 1e18);
        assertEq(qq[2], qq[0], "unrelated pair: same forward quote");
        assertEq(qq[3], qq[1], "unrelated pair: same inverse quote");
        assertEq(qq[4], qq[0], "direct Pyth push: same forward quote");
        assertEq(qq[5], qq[1], "direct Pyth push: same inverse quote");
        // fee quote for an unrelated pair equals the real one (both ignore the pair), so nothing is mispriced
        assertEq(x.getUpdateFee(address(0xdead), address(0xbeef), abi.encode(legs)), x.getUpdateFee(address(weth), address(usd), abi.encode(legs)));
    }

    // ================================================================ B-S08
    /// The only snapshotted default that governance cannot change later is the quote decimals/symbol override.
    /// A market created before the override (synth decimals 18) and an identical market created after it
    /// (synth decimals 6) give the same users the same base back after the same history (price -10%, 7 days,
    /// partial redeems). The override changes synth units and names only, not value.
    function test_BS08_preOverrideMarketSameValue() public {
        TokB other = new TokB("Other", "OTH", 18);
        AggB agg2 = new AggB();
        agg2.set(2000e8, block.timestamp);
        ChainlinkOracle o = new ChainlinkOracle(address(other), address(usd), address(agg2), 1 hours);
        curator.govSetConfig(address(other), address(usd), address(o));
        MarketParams memory q = MarketParams({baseToken: address(other), quoteToken: address(usd), curator: address(curator), lex: address(lex)});
        vm.prank(eve);
        MarketId qid = cov.createMarket(q, ""); // before the override
        // governance now sets the overrides it intended for new markets
        lex.setQuoteTokenDecimalsOverrideForNewMarkets(address(usd), 6);
        lex.setQuoteTokenSymbolOverrideForNewMarkets(address(usd), "USD");
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(other), address(usd), address(o));
        cov.setEnabledCurator(address(c2), true);
        MarketParams memory r = MarketParams({baseToken: address(other), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId rid = cov.createMarket(r, "");
        assertEq(lex.getLexConfig(qid).scaleDecimals, 0, "early market: synth decimals 18 (no override)");
        assertEq(lex.getLexConfig(rid).scaleDecimals, 12, "later market: synth decimals 6 (override)");
        (ERC20 qa, ERC20 qz) = _synths(qid);
        (ERC20 ra, ERC20 rz) = _synths(rid);
        assertEq(qz.decimals(), 18);
        assertEq(rz.decimals(), 6);

        other.mint(alice, 100e18); other.mint(bob, 100e18);
        vm.prank(alice); other.approve(address(cov), type(uint256).max);
        vm.prank(bob); other.approve(address(cov), type(uint256).max);
        _mint(alice, qid, q, 1e18); _mint(bob, qid, q, 1e18);
        _mint(alice, rid, r, 1e18); _mint(bob, rid, r, 1e18);
        // bob sells 20% of his zTokens for aTokens in both markets
        uint256 bq = qz.balanceOf(bob) / 5; uint256 br = rz.balanceOf(bob) / 5;
        vm.prank(bob); cov.swap(_swapP(qid, q, AssetType.DEBT, AssetType.LEVERAGE, bob, bq, "", 0));
        vm.prank(bob); cov.swap(_swapP(rid, r, AssetType.DEBT, AssetType.LEVERAGE, bob, br, "", 0));
        vm.warp(block.timestamp + 7 days);
        agg2.set(1800e8, block.timestamp);
        uint256[4] memory outs;
        outs[0] = _redeem(alice, qid, q, qa.balanceOf(alice) / 5, qz.balanceOf(alice) / 5);
        outs[1] = _redeem(alice, rid, r, ra.balanceOf(alice) / 5, rz.balanceOf(alice) / 5);
        outs[2] = _redeem(bob, qid, q, qa.balanceOf(bob) / 5, qz.balanceOf(bob) / 5);
        outs[3] = _redeem(bob, rid, r, ra.balanceOf(bob) / 5, rz.balanceOf(bob) / 5);
        emit log_named_uint("alice redeem, market created before override (wei)", outs[0]);
        emit log_named_uint("alice redeem, market created after override  (wei)", outs[1]);
        emit log_named_uint("bob redeem, before override (wei)", outs[2]);
        emit log_named_uint("bob redeem, after override  (wei)", outs[3]);
        uint256 dA = outs[0] > outs[1] ? outs[0] - outs[1] : outs[1] - outs[0];
        uint256 dB = outs[2] > outs[3] ? outs[2] - outs[3] : outs[3] - outs[2];
        emit log_named_uint("|difference| alice (wei)", dA);
        emit log_named_uint("|difference| bob (wei)", dB);
        assertLe(dA * 1e7, outs[1], "alice: same value to within 0.1 ppm");
        assertLe(dB * 1e7, outs[3], "bob: same value to within 0.1 ppm");
        assertGe(outs[0], outs[1], "the pre-override (18-dec synth) market pays alice slightly MORE, not less");
        assertGe(outs[2], outs[3], "and bob too: no user loss from the snapshotted decimals");
        assertEq(outs[0] - outs[1], 2061124898, "alice: +2.06e9 wei (10 ppb) in the early market");
        assertEq(outs[2] - outs[3], 1408632805, "bob: +1.41e9 wei (7 ppb) in the early market");
    }

    /// B-S08 (2): a non-ERC20 quote (the case the overrides exist for) cannot get a market before the symbol override.
    function test_BS08_isoQuoteNeedsSymbolOverrideFirst() public {
        address iso = address(0x348);
        AggB agg3 = new AggB(); agg3.set(2000e8, block.timestamp);
        TokB w2 = new TokB("W2", "W2", 18);
        ChainlinkOracle o3 = new ChainlinkOracle(address(w2), iso, address(agg3), 1 hours);
        curator.govSetConfig(address(w2), iso, address(o3));
        vm.prank(eve);
        vm.expectRevert(LSErrors.E_LEX_QuoteAssetHasNoSymbol.selector);
        cov.createMarket(MarketParams({baseToken: address(w2), quoteToken: iso, curator: address(curator), lex: address(lex)}), "");
    }

    // ================================================================ B-S10
    /// The stale-oracle block is not permanent and costs no one anything. (a) Pyth market: governance (and any user)
    /// passes fresh update data with the call and it goes through at once. (b) Chainlink market: the block ends with the
    /// next feed update and alice's redeem then pays exactly what it pays with a feed that never went stale.
    function test_BS10_workaroundAndNoLoss() public {
        // (a) Pyth market, 15-minute maxStaleness, feed 2 hours stale
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(pythOracle));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        _mint(alice, qid, q, 1e18);
        vm.warp(block.timestamp + 2 hours);
        agg.set(2000e8, block.timestamp - 2 hours); // Chainlink feed also stale
        vm.expectRevert();
        cov.setMarketProtocolFee(qid, q, "", 0, UtilsLib.encodeFee(0, 100));
        bytes memory upd = _pythData(2000e8, block.timestamp);
        vm.deal(address(this), 1 ether);
        cov.setMarketProtocolFee{value: 1}(qid, q, upd, 1, UtilsLib.encodeFee(0, 100));
        assertEq(lex.getProtocolFee(qid), UtilsLib.encodeFee(0, 100), "fee change goes through with update data");
        vm.prank(alice);
        cov.mint{value: 0}(_mp(qid, q, alice, 1e17, "", 0)); // fresh now: user actions work too
        // (b) Chainlink market: compare alice's exit after a stale period vs a never-stale feed
        agg.set(2000e8, block.timestamp);
        _mint(alice, id, p, 1e18);
        _mint(bob, id, p, 1e18);
        (ERC20 A, ERC20 Z) = _synths(id);
        uint256 s = vm.snapshot();
        vm.warp(block.timestamp + 3 hours); agg.set(2000e8, block.timestamp);
        uint256 outFresh = _redeem(alice, id, p, A.balanceOf(alice) / 5, Z.balanceOf(alice) / 5);
        vm.revertTo(s);
        vm.warp(block.timestamp + 3 hours); // feed last updated 3h+ ago: stale
        RedeemParams memory rr = _rp(id, p, alice, A.balanceOf(alice) / 5, Z.balanceOf(alice) / 5);
        vm.prank(alice);
        vm.expectRevert();
        cov.redeem(rr);
        agg.set(2000e8, block.timestamp); // feed heartbeat
        uint256 outAfter = _redeem(alice, id, p, A.balanceOf(alice) / 5, Z.balanceOf(alice) / 5);
        emit log_named_uint("alice redeem, feed never stale (wei)", outFresh);
        emit log_named_uint("alice redeem, after stale period ends (wei)", outAfter);
        assertEq(outAfter, outFresh, "no loss: identical payout once the feed updates");
    }

    // ================================================================ B-S11
    /// No in-scope contract consumes LEX quotes with a caller-chosen supply: Covenant's previews pass the stored
    /// baseSupply, the state-changing LEX entry points are onlyCovenantCore, and arbitrary-supply quotes move nothing.
    function test_BS11_noConsumerOfArbitraryQuote() public {
        _mint(alice, id, p, 10e18);
        vm.warp(block.timestamp + 1 hours); agg.set(2000e8, block.timestamp);
        uint256 realSupply = cov.getMarketState(id).baseSupply;
        MintParams memory m = _mp(id, p, eve, 1e18, "", 0);
        RedeemParams memory rp = _rp(id, p, eve, 1e15, 1e15);
        SwapParams memory sp = _swapP(id, p, AssetType.BASE, AssetType.DEBT, eve, 1e17, "", 0);
        // previews == LEX quote with the stored supply
        (uint256 pa, uint256 pz,,,) = cov.previewMint(m);
        (uint256 qa, uint256 qz,,,) = lex.quoteMint(m, eve, realSupply);
        assertEq(pa, qa); assertEq(pz, qz);
        (uint256 ps,,,) = cov.previewSwap(sp);
        (uint256 qs,,,) = lex.quoteSwap(sp, eve, realSupply);
        assertEq(ps, qs);
        // arbitrary-supply quotes leave every state variable untouched
        bytes32 h0 = keccak256(abi.encode(lex.getLexState(id), cov.getMarketState(id), weth.balanceOf(address(cov))));
        vm.startPrank(eve);
        lex.quoteMint(m, eve, realSupply * 50);
        lex.quoteSwap(sp, eve, realSupply * 50);
        try lex.quoteRedeem(rp, eve, realSupply * 50) {} catch {}
        vm.stopPrank();
        assertEq(keccak256(abi.encode(lex.getLexState(id), cov.getMarketState(id), weth.balanceOf(address(cov)))), h0, "no state moved");
        // the state-changing LEX functions refuse anyone but Covenant
        vm.startPrank(eve);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.mint(m, eve, realSupply * 50);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.redeem(rp, eve, realSupply * 50);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.swap(sp, eve, realSupply * 50);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.updateState(id, p, realSupply * 50, "");
        vm.stopPrank();
    }

    // ================================================================ B-S13 / C-S08 / D-S06
    function _pythMarket(PythRealFeeR2 px) internal returns (MarketId qid, MarketParams memory q) {
        PythOracle po = new PythOracle(address(px), address(weth), address(usd), FEED, 15 minutes, 100);
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(po));
        cov.setEnabledCurator(address(c2), true);
        bytes[] memory arr = new bytes[](1);
        arr[0] = abi.encode(PythStructs.Price({price: 2000e8, conf: 0, expo: -8, publishTime: block.timestamp}));
        px.updatePriceFeeds{value: 1}(arr);
        q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        qid = cov.createMarket(q, "");
    }

    /// Pyth fee changes EVERY block (1..5 wei) for 60 blocks. alice mints every block through her own helper
    /// contract that reads the fee via previewMint and pays it in the same transaction: 60/60 succeed, she pays
    /// exactly the sum of the fees, no ETH stays in Covenant or the helper. A fee change cannot fall between quote and
    /// payment inside one transaction, so no sustained block exists.
    function test_BS13_feeChangingEveryBlockNoBlock() public {
        PythRealFeeR2 px = new PythRealFeeR2();
        (MarketId qid, MarketParams memory q) = _pythMarket(px);
        UserPayExactRouter router = new UserPayExactRouter(cov);
        vm.prank(alice); weth.approve(address(router), type(uint256).max);
        vm.deal(alice, 1 ether);
        uint256 eth0 = alice.balance;
        uint256 sumFees; uint256 ok;
        (ERC20 A,) = _synths(qid);
        for (uint256 i; i < 60; i++) {
            vm.roll(block.number + 1);
            vm.warp(block.timestamp + 12);
            uint256 f = 1 + (uint256(keccak256(abi.encode(block.number))) % 5);
            px.setFee(f); // Pyth governance moves the fee this block
            bytes memory upd = _pythData(2000e8, block.timestamp);
            vm.prank(alice);
            (,, uint256 paid) = router.mintPayingQuotedFee{value: 100}(_mp(qid, q, alice, 1e16, upd, 0));
            assertEq(paid, f);
            sumFees += f; ok++;
        }
        emit log_named_uint("mints attempted / succeeded", ok);
        emit log_named_uint("ETH paid by alice (wei)", eth0 - alice.balance);
        emit log_named_uint("sum of per-block Pyth fees (wei)", sumFees);
        assertEq(ok, 60);
        assertEq(eth0 - alice.balance, sumFees, "alice pays exactly the fees, nothing more");
        assertEq(address(cov).balance + address(router).balance, 0, "no ETH left behind");
        assertGt(A.balanceOf(alice), 0);
        // and a user who does not want to pay at all can mint with no update data once anyone has pushed a fresh price
        vm.prank(alice);
        cov.mint(_mp(qid, q, alice, 1e16, "", 0));
    }
}
