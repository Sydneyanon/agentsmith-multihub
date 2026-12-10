// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../A/BaseA.sol";
import {UtilsLib} from "src/libraries/Utils.sol";
import {IERC20Metadata} from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";
import {LexParams} from "src/lex/latentswap/interfaces/ILatentSwapLEX.sol";

/// Base token whose name() tries a state-changing re-entry into Covenant (updateState on a live market) and
/// reports in the returned string whether the re-entry went through. No ERC20 inheritance so name() can be non-view.
contract ReentryNameTokR1 {
    Covenant public c; MarketId public m; MarketParams internal p;
    function arm(Covenant c_, MarketId m_, MarketParams memory p_) external { c = c_; m = m_; p = p_; }
    function name() external returns (string memory) {
        try c.updateState(m, p, "", 0) { return "REENTERED"; } catch { return "BLOCKED"; }
    }
    function symbol() external pure returns (string memory) { return "RNT"; }
    function decimals() external pure returns (uint8) { return 18; }
    function totalSupply() external pure returns (uint256) { return 0; }
}

/// Re-opened notes, batch 1 (N-A-25, N-B-57, N-C-82, N-D-106)
contract NotesR1 is BaseA {
    function setUp() public { _deploy(0, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    function upd() public { vm.prank(eve); cov.updateState(mid, mp, "", 0); }
    function extRedeem(address w, uint256 a, uint256 z) external returns (uint256) { return _redeem(w, a, z); }

    // ---------------- N-A-25: scaled-liquidity branch must be price-neutral ----------------
    function _ratio(int256 ans) internal returns (uint256) {
        feed.set(ans);
        LexParams memory lp = lex.getLexParams();
        int8 s = lex.getLexConfig(mid).scaleDecimals;
        uint256 conc = s > 0 ? (uint256(1) << 192) / (lp.targetXvsL * (10 ** uint8(s)))
                             : ((uint256(1) << 192) * (10 ** uint8(-s))) / lp.targetXvsL;
        return cur.getQuote(conc, address(base), address(quote));
    }
    // divScaleFactorX96 > Q96 with baseSupply < Q96  <=>  (ratio * 2^96) >> 152 > 2^96
    // (saturatingMulShr saturates, so any ratio >= 2^152 + 2^56 lands in the scaled branch)
    function _scaled(int256 ans) internal returns (bool) { return _ratio(ans) >= (uint256(1) << 152) + (uint256(1) << 56); }

    function test_NA25_scaledBranchPriceNeutral() public {
        // WBTC-like base (8 dec) quoted in an 18-dec stable: threshold sits at a high but finite price
        _deploy(0, 8000, 1.2e18, 30 days, 8, 18, 1e5 * 1e8);
        uint256 lo = 1; uint256 hi = uint256(1) << 120;
        while (hi - lo > 1) { uint256 m = (lo + hi) / 2; if (_scaled(int256(m))) hi = m; else lo = m; }
        assertFalse(_scaled(int256(lo))); assertTrue(_scaled(int256(hi)));
        emit log_named_uint("feed answer just below threshold (unscaled)", lo);
        emit log_named_uint("feed answer at threshold (scaled)", hi);
        // market created and filled with the price a little below the threshold
        int256 pLo = int256(lo) - int256(lo / 1e9); int256 pHi = int256(hi) + int256(hi / 1e9);
        assertFalse(_scaled(pLo)); assertTrue(_scaled(pHi));
        feed.set(pLo); upd();
        (uint256 a, uint256 z) = _mint(alice, 100e8);
        _tick(1 hours); feed.set(pLo); upd();
        uint160 sqLo = lex.getLexState(mid).lastSqrtPriceX96;
        uint256 s0 = vm.snapshot();
        uint256 outLo = this.extRedeem(alice, a / 10, z / 10);
        vm.revertTo(s0);
        feed.set(pHi); upd();
        uint160 sqHi = lex.getLexState(mid).lastSqrtPriceX96;
        uint256 outHi = this.extRedeem(alice, a / 10, z / 10);
        emit log_named_uint("sqrtPriceX96 unscaled (p-1e-9)", sqLo);
        emit log_named_uint("sqrtPriceX96 scaled   (p+1e-9)", sqHi);
        emit log_named_uint("redeem 10% unscaled", outLo);
        emit log_named_uint("redeem 10% scaled  ", outHi);
        uint256 dSq = sqLo > sqHi ? sqLo - sqHi : sqHi - sqLo;
        uint256 dOut = outLo > outHi ? outLo - outHi : outHi - outLo;
        emit log_named_uint("|d sqrtPrice| ppb", dSq * 1e9 / sqLo);
        emit log_named_uint("|d redeem out| wei", dOut);
        assertLe(dSq * 1e9 / sqLo, 2, "crossing into the scaled branch moves the market price by <= 2 ppb (price moved 2 ppb)");
        assertLe(dOut, 1, "same 10% redeem pays the same base amount on both sides of the threshold");
    }

    // ---------------- N-B-57: createMarket re-entry from the base token's metadata calls ----------------
    function test_NB57_metadataReentryBlocked() public {
        ReentryNameTokR1 t = new ReentryNameTokR1();
        t.arm(cov, mid, mp);
        // outside a static context the same name() call does re-enter Covenant and change state
        assertEq(t.name(), "REENTERED");
        MockFeedA f2 = new MockFeedA(); f2.set(1e8);
        ChainlinkOracle o2 = new ChainlinkOracle(address(t), address(quote), address(f2), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(t), address(quote), address(o2));
        MarketParams memory q = MarketParams({baseToken: address(t), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        vm.prank(eve);
        MarketId qid = cov.createMarket(q, "");
        string memory nm = IERC20Metadata(lex.getSynthTokens(qid).aToken).name();
        emit log(nm);
        // initMarket reads name() with staticcall: the re-entry attempt reverts inside the token and the market is created
        assertEq(keccak256(bytes(nm)), keccak256(bytes("BLOCKED x5 Leverage Coin (USDC/1M)")));
    }

    // ---------------- N-C-82: long idle with max protocol fee cannot underflow baseSupply ----------------
    function test_NC82_longIdleMaxFee() public {
        vm.prank(gov); cov.setMarketProtocolFee(mid, mp, "", 0, UtilsLib.encodeFee(3000, 500));
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        _tick(100 * 365 days); upd();
        uint256 fee1 = cov.getMarketState(mid).protocolFeeGrowth;
        uint256 bs1 = _baseSupply();
        emit log_named_uint("fee after 100y idle", fee1); emit log_named_uint("baseSupply", bs1);
        assertEq(fee1, 100e18 / 8, "fee capped at base/8 (12.5%) despite 500% linear tvl fee");
        assertEq(bs1 + fee1, 100e18);
        _tick(100 * 365 days); upd();
        _tick(100 * 365 days); upd();
        uint256 fee3 = cov.getMarketState(mid).protocolFeeGrowth; uint256 bs3 = _baseSupply();
        emit log_named_uint("fee after 3 x 100y idle", fee3); emit log_named_uint("baseSupply", bs3);
        assertEq(bs3 + fee3, 100e18, "accounting conserved");
        uint256 out = _redeem(alice, a, z);
        emit log_named_uint("alice full redeem", out);
        assertEq(out, bs3, "last holder gets all remaining base, no underflow");
        assertEq(out + fee3, 100e18);
        assertEq(base.balanceOf(address(cov)), fee3);
    }

    // ---------------- N-D-106: small-market mint-cap branch (V12 QA) ----------------
    function test_ND106_smallMarketBigMint() public {
        (uint256 a, uint256 z) = _mint(alice, 0.5e18); // supply 0.5e18 <= 2^60: "small market" branch
        _tick(1 hours);
        uint256 s = vm.snapshot();
        uint256 ctl = _redeem(alice, a, z);
        vm.revertTo(s);
        uint256 e0 = base.balanceOf(eve);
        (uint256 ea, uint256 ez) = _mint(eve, 1e27); // 2e9 x the market in one call (allowed by the small-market branch)
        uint256 eveOut = _redeem(eve, ea, ez);
        uint256 aliceOut = _redeem(alice, a, z);
        emit log_named_uint("alice redeem, control", ctl);
        emit log_named_uint("alice redeem, after eve 1e27 mint+redeem", aliceOut);
        emit log_named_uint("eve round-trip loss (wei)", e0 - base.balanceOf(eve));
        assertLe(base.balanceOf(eve), e0, "eve gains nothing");
        assertGe(aliceOut + 1, ctl, "alice loses at most 1 wei");
        assertGt(eveOut, 0);
    }
}
