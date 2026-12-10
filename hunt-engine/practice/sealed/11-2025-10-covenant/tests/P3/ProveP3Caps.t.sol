// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../D/BaseD.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {Errors} from "src/libraries/Errors.sol";

/// Prover P3: caps, redeem-cap exits, swap-to-base cap, flash-mint ETWAP, price crash, shared base.
/// Real: Covenant, LatentSwapLEX (+libs), SynthToken, CovenantCurator, ChainlinkOracle. Mocked: Chainlink feed, ERC20s.
contract ProveP3Caps is BaseD {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    function _etwap() internal view returns (uint256) { return lex.getLexState(mid).lastETWAPBaseSupply; }
    function _tryMint(address who, uint256 amt) internal returns (bool ok, bytes4 sel) {
        vm.prank(who);
        try cov.mint(MintParams({marketId: mid, marketParams: mp, baseAmountIn: amt, to: who, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0})) returns (uint256, uint256) {
            ok = true;
        } catch (bytes memory e) { if (e.length >= 4) sel = bytes4(e); }
    }
    function _tryRedeem(address who, uint256 a, uint256 z) internal returns (bool ok, bytes4 sel, uint256 out) {
        vm.prank(who);
        try cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0})) returns (uint256 o) {
            ok = true; out = o;
        } catch (bytes memory e) { if (e.length >= 4) sel = bytes4(e); }
    }
    function _trySwap(address who, AssetType i, AssetType o, uint256 amt, bool exactIn) internal returns (bool ok, bytes4 sel, uint256 r) {
        vm.prank(who);
        try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: i, assetOut: o, to: who, amountSpecified: amt, amountLimit: exactIn ? 0 : type(uint256).max, isExactIn: exactIn, data: "", msgValue: 0})) returns (uint256 x) {
            ok = true; r = x;
        } catch (bytes memory e) { if (e.length >= 4) sel = bytes4(e); }
    }
    uint256 _aA; uint256 _aZ;
    function _alice24() internal returns (bool ok) { (ok, , ) = _tryRedeem(alice, _aA * 24 / 100, _aZ * 24 / 100); }
    function _warm(uint256 n) internal { for (uint256 i; i < n; i++) { _tick(30 minutes); _update(); } }

    // ---------------------------------------------------------------- D-S08
    /// Small-market regime (baseSupply <= 2^60): a single mint can be 100,000x the market size.
    function test_DS08_smallMarketMintCapBypass() public {
        assertEq(lex.getLexConfig(mid).noCapLimit, 60);
        _mint(alice, 1e15);
        uint256 s0 = _baseSupply();
        (bool ok, ) = _tryMint(bob, 100e18); // 100,000x supply, same block, ETWAP ~0
        assertTrue(ok, "mint 1e5 x supply accepted in small-market regime");
        emit log_named_uint("supply before", s0);
        emit log_named_uint("supply after one mint", _baseSupply());
        emit log_named_uint("ETWAP", _etwap());
        // above 2^60 the normal cap applies: mint > supply reverts
        bytes4 sel;
        (ok, sel) = _tryMint(bob, _baseSupply() + 1);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_MintCapExceeded.selector);
    }

    // ---------------------------------------------------------------- A-D01 / N-notes-a.md:15
    /// 1 << noCapLimit: if it were evaluated in uint8 it would be 0 and every non-empty market would be capped.
    /// Supply 1.1e18 (< 2^60 = 1.1529e18): mint 2e18 (> supply) accepted.
    function test_AD01_noCapShiftIsUint256_below() public {
        _mint(alice, 1.1e18);
        assertLe(_baseSupply(), uint256(1) << 60);
        (bool ok, ) = _tryMint(bob, 2e18);
        assertTrue(ok, "small-market branch taken at 1.1e18 (shift is 2^60, not 0)");
    }
    /// Supply 1.2e18 (> 2^60): the same 2e18 mint reverts with the cap.
    function test_AD01_noCapShiftIsUint256_above() public {
        _mint(alice, 1.2e18);
        assertGt(_baseSupply(), uint256(1) << 60);
        (bool ok, bytes4 sel) = _tryMint(bob, 2e18);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_MintCapExceeded.selector);
    }
    /// Redeem side: dust holder present, supply 1.1e18: a 95% partial redeem passes (no cap); at 1.2e18 it reverts.
    function test_AD01_noCapShift_redeemSide() public {
        _mint(eve, 1e12);
        (uint256 a, uint256 z) = _mint(alice, 1.1e18 - 1e12);
        _warm(4);
        (bool ok, , ) = _tryRedeem(alice, a * 95 / 100, z * 95 / 100);
        assertTrue(ok, "below 2^60: no redeem cap");
        (a, z) = _mint(bob, 1.2e18);
        _warm(8);
        bytes4 sel;
        (ok, sel, ) = _tryRedeem(bob, a * 95 / 100, z * 95 / 100);
        assertFalse(ok, "above 2^60: redeem cap applies");
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
    }

    // ---------------------------------------------------------------- A-D02 / N-notes-a.md:16
    /// Holder with ~100% of a market tries 25% steps, then falls back to 20% steps: can she fully exit?
    function test_AD02_holderCannotFullyExit() public {
        _mint(eve, 1e12); // dust holder keeps alice off the full-redeem branch
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        _warm(12);
        // a few swaps so ETWAP/state is not perfectly flat
        _swap(bob, AssetType.BASE, AssetType.DEBT, 1e18, true);
        _tick(1 hours); _update();
        a = aTok.balanceOf(alice); z = zTok.balanceOf(alice);
        (bool ok25, bytes4 sel25, ) = _tryRedeem(alice, a / 4, z / 4);
        emit log_named_uint("25% redeem ok (1/0)", ok25 ? 1 : 0);
        emit log_named_bytes32("25% redeem err", bytes32(sel25));
        uint256 b0 = base.balanceOf(alice);
        uint256 calls; uint256 fails; uint256 start = block.timestamp;
        while ((aTok.balanceOf(alice) > 0 || zTok.balanceOf(alice) > 0) && block.timestamp - start < 20 days) {
            _tick(6 hours); _update();
            a = aTok.balanceOf(alice); z = zTok.balanceOf(alice);
            (bool ok, bytes4 e1, ) = _tryRedeem(alice, a, z);
            bytes4 e2;
            if (!ok) (ok, e2, ) = _tryRedeem(alice, a > 5 ? a / 5 : a, z > 5 ? z / 5 : z);
            if (!ok && z > 0) (ok, , ) = _tryRedeem(alice, 0, z); // all z (lowers LTV)
            if (!ok && a > 0) (ok, , ) = _tryRedeem(alice, a, 0); // all a
            if (!ok && z > 0) (ok, , ) = _tryRedeem(alice, 0, z > 5 ? z / 5 : z); // z-only chunk
            if (!ok && a > 0) (ok, , ) = _tryRedeem(alice, a > 5 ? a / 5 : a, 0);
            if (ok) calls++; else { fails++; if (fails <= 2) { emit log_named_uint(" stuck a", a); emit log_named_uint(" stuck z", z); emit log_named_uint(" base", _baseSupply()); emit log_named_uint(" sqrtP", lex.getLexState(mid).lastSqrtPriceX96); emit log_named_bytes32(" full err", bytes32(e1)); emit log_named_bytes32(" 20% err", bytes32(e2)); } }
        }
        emit log_named_uint("hours tried", (block.timestamp - start) / 1 hours);
        emit log_named_uint("redeem calls", calls);
        emit log_named_uint("failed attempts", fails);
        emit log_named_uint("alice base received", base.balanceOf(alice) - b0);
        emit log_named_uint("alice aTokens left", aTok.balanceOf(alice));
        emit log_named_uint("alice zTokens left", zTok.balanceOf(alice));
        emit log_named_uint("residual baseSupply", _baseSupply());
        // value of the stuck aTokens: what alice gets once bob (z holder) leaves
        assertGt(aTok.balanceOf(alice), 0, "alice could not fully exit in 20 days");
        uint256 s1 = vm.snapshot();
        for (uint256 k; k < 40 && zTok.balanceOf(bob) > 0; k++) {
            uint256 bz = zTok.balanceOf(bob);
            (bool okb, , ) = _tryRedeem(bob, 0, bz);
            if (!okb) _tryRedeem(bob, 0, bz / 5 + 1);
            _tick(6 hours); _update();
        }
        uint256 b1 = base.balanceOf(alice);
        (bool okA, bytes4 eA, ) = _tryRedeem(alice, aTok.balanceOf(alice), 0);
        emit log_named_uint("after bob leaves, alice a-redeem ok", okA ? 1 : 0);
        emit log_named_bytes32("  err", bytes32(eA));
        emit log_named_uint("after bob leaves, value of stuck aTokens (wei base)", base.balanceOf(alice) - b1);
        vm.revertTo(s1);
        _yearLoop();
    }

    function _yearLoop() internal {
        // keep trying weekly for one more year with nobody else acting
        uint256 a = aTok.balanceOf(alice);
        bool freed; uint256 wk;
        for (uint256 w; w < 52 && !freed; w++) {
            _tick(7 days); _update(); wk = w + 1;
            (freed, , ) = _tryRedeem(alice, a, 0);
            if (!freed) (freed, , ) = _tryRedeem(alice, a / 10, 0);
        }
        emit log_named_uint("freed within +1 year (1/0)", freed ? 1 : 0);
        emit log_named_uint("weeks until an a-redeem passed", wk);
        emit log_named_uint("alice aTokens left after that", aTok.balanceOf(alice));
        emit log_named_uint("sqrtP after", lex.getLexState(mid).lastSqrtPriceX96);
    }

    // ---------------------------------------------------------------- D-D02
    /// Base-out swap must respect the redeem cap; exact-out base-out is not allowed.
    function test_DD02_swapToBaseRespectsRedeemCap() public {
        _mint(eve, 1e12);
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        _warm(12);
        a;
        // redeem of the same size reverts with the cap
        (bool okR, bytes4 selR, ) = _tryRedeem(alice, 0, z);
        assertFalse(okR); assertEq(selR, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // zToken -> BASE exactIn of all zTokens (~80% of base) reverts with the cap too
        (bool ok, bytes4 sel, ) = _trySwap(alice, AssetType.DEBT, AssetType.BASE, z, true);
        assertFalse(ok, "swap-to-base does not bypass the cap");
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // exactOut base-out reverts as not allowed
        (ok, sel, ) = _trySwap(alice, AssetType.DEBT, AssetType.BASE, 50e18, false);
        assertFalse(ok);
        emit log_named_bytes32("exactOut base-out err", bytes32(sel));
        assertEq(sel, LSErrors.E_LEX_OperationNotAllowed.selector);
        // a small swap-to-base inside the cap works
        (ok, , ) = _trySwap(alice, AssetType.DEBT, AssetType.BASE, z / 10, true);
        assertTrue(ok);
    }

    // ---------------------------------------------------------------- D-D03
    /// Flash mint (same block mint+redeem) and one-block mint: effect on ETWAP and on alice's redeem capacity.
    function _dd03Setup() internal returns (uint256 e0) {
        _mint(eve, 1e12);
        (_aA, _aZ) = _mint(alice, 100e18);
        _warm(24);
        _tick(12); _update();
        e0 = _etwap();
    }
    function test_DD03_control() public {
        _dd03Setup();
        _tick(12);
        assertTrue(_alice24(), "control: alice 24% redeem ok");
    }
    function test_DD03_flashMintSameBlock() public {
        uint256 e0 = _dd03Setup();
        (uint256 ba, uint256 bz) = _mint(bob, 90e18);
        (bool okF, bytes4 selF, uint256 outF) = _tryRedeem(bob, ba, bz);
        uint256 e1 = _etwap();
        emit log_named_uint("ETWAP before", e0);
        emit log_named_uint("ETWAP after same-block flash", e1);
        emit log_named_uint("flash redeem ok", okF ? 1 : 0);
        emit log_named_bytes32("flash redeem err", bytes32(selF));
        emit log_named_uint("flash redeem out", outF);
        _tick(12);
        assertTrue(_alice24(), "alice 24% redeem ok after flash");
        assertEq(e1, e0, "same-block flash leaves ETWAP unchanged");
    }
    function test_DD03_oneBlockMint() public {
        uint256 e0 = _dd03Setup();
        _mint(bob, 90e18);
        _tick(12); _update();
        uint256 e2 = _etwap();
        uint256 bobA = aTok.balanceOf(bob); uint256 bobZ = zTok.balanceOf(bob);
        (bool okB, , ) = _tryRedeem(bob, bobA, bobZ);
        if (!okB) { (okB, , ) = _tryRedeem(bob, bobA * 40 / 100, bobZ * 40 / 100); }
        _tick(12);
        bool okA2 = _alice24();
        emit log_named_uint("ETWAP before", e0);
        emit log_named_uint("ETWAP after 1-block mint", e2);
        emit log_named_uint("bob exit ok", okB ? 1 : 0);
        emit log_named_uint("baseSupply after bob exit", _baseSupply());
        assertTrue(okA2, "alice 24% redeem ok after one-block mint");
    }

    // ---------------------------------------------------------------- D-D01
    /// Price crash to the minimum feed answer (1 = 1e-8 USD/WETH) with two zToken holders.
    function test_DD01_priceCrashToOne_partialZHoldersBlocked() public {
        (uint256 aa, uint256 az) = _mint(alice, 0.3e18);
        (uint256 ba, uint256 bz) = _mint(bob, 0.3e18);
        aa; ba;
        _tick(1 days); _update();
        _price(1); _update();
        emit log_named_uint("baseSupply after crash", _baseSupply());
        (bool okA, bytes4 selA, uint256 outA) = _tryRedeem(alice, 0, az);
        emit log_named_uint("alice full z redeem ok", okA ? 1 : 0);
        emit log_named_bytes32("alice err", bytes32(selA));
        emit log_named_uint("alice out", outA);
        (bool okB, bytes4 selB, uint256 outB) = _tryRedeem(bob, 0, zTok.balanceOf(bob));
        emit log_named_uint("bob full z redeem ok", okB ? 1 : 0);
        emit log_named_bytes32("bob err", bytes32(selB));
        emit log_named_uint("bob out", outB);
        emit log_named_uint("residual baseSupply", _baseSupply());
        // observed: at answer 1 (liquidity == 0) neither partial z holder can exit
        assertFalse(okA || okB, "both partial z holders blocked");
        assertEq(selA, LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        assertEq(_baseSupply(), 0.6e18);
        bz;
    }
    /// Price scan: at which feed answer do two partial zToken holders stop being able to exit?
    function test_DD01_priceScan() public {
        _mint(alice, 0.3e18);
        _mint(bob, 0.3e18);
        _tick(1 days); _update();
        int256[10] memory ps = [int256(3000e8), 1200e8, 300e8, 30e8, 1e8, 1e7, 1e6, 1e5, 1e4, 1];
        for (uint256 i; i < 10; i++) {
            uint256 s = vm.snapshot();
            _price(ps[i]); _update();
            (bool ok, bytes4 sel, uint256 out) = _tryRedeem(alice, 0, zTok.balanceOf(alice));
            emit log_named_int("price answer (1e8 = 1 USD)", ps[i]);
            emit log_named_uint("   alice full-z redeem ok", ok ? 1 : 0);
            emit log_named_bytes32("   err", bytes32(sel));
            emit log_named_uint("   out", out);
            vm.revertTo(s);
        }
    }
    /// Same crash with 20 WETH (above the no-cap regime).
    function test_DD01_priceCrashToOne_large_blockedUntilRecovery() public {
        (, uint256 az) = _mint(alice, 10e18);
        _warm(12);
        _mint(bob, 9e18);
        _warm(12);
        _price(1); _update();
        (bool okA, bytes4 selA, uint256 outA) = _tryRedeem(alice, 0, az);
        emit log_named_uint("[large] alice z redeem ok", okA ? 1 : 0);
        emit log_named_bytes32("[large] alice err", bytes32(selA));
        emit log_named_uint("[large] alice out", outA);
        uint256 start = block.timestamp; uint256 calls;
        address[2] memory us = [alice, bob];
        while ((zTok.balanceOf(alice) + zTok.balanceOf(bob)) > 0 && block.timestamp - start < 10 days) {
            _tick(6 hours); _update();
            for (uint256 i; i < 2; i++) {
                uint256 zz = zTok.balanceOf(us[i]);
                if (zz == 0) continue;
                (bool ok, , ) = _tryRedeem(us[i], 0, zz);
                if (!ok) (ok, , ) = _tryRedeem(us[i], 0, zz / 5 + 1);
                if (ok) calls++;
            }
        }
        emit log_named_uint("[large] hours for both to exit", (block.timestamp - start) / 1 hours);
        emit log_named_uint("[large] calls", calls);
        emit log_named_uint("[large] residual baseSupply", _baseSupply());
        assertGt(zTok.balanceOf(alice) + zTok.balanceOf(bob), 0, "z holders still blocked after 10 days at answer 1");
        // price recovers to 1 USD: exits work again
        _price(1e8); _update();
        (bool okR, , ) = _tryRedeem(alice, 0, zTok.balanceOf(alice) / 5);
        emit log_named_uint("[large] after recovery to 1 USD, 20% z redeem ok", okR ? 1 : 0);
        assertTrue(okR);
    }

    // ---------------------------------------------------------------- B-D01
    /// Two markets on the same base: eve's activity (incl. crash of her market's feed) cannot take market 1 base.
    function test_BD01_sharedBaseSilo() public {
        TokD q2 = new TokD("USDT", 18);
        MockFeedD f2 = new MockFeedD(); f2.set(3000e8);
        ChainlinkOracle o2 = new ChainlinkOracle(address(base), address(q2), address(f2), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(base), address(q2), address(o2));
        MarketParams memory mp2 = MarketParams({baseToken: address(base), quoteToken: address(q2), curator: address(cur), lex: address(lex)});
        MarketId mid2 = cov.createMarket(mp2, "");
        SynthTokens memory st2 = lex.getSynthTokens(mid2);

        (uint256 aa, uint256 az) = _mint(alice, 1e18);
        vm.prank(eve);
        cov.mint(MintParams({marketId: mid2, marketParams: mp2, baseAmountIn: 1e18, to: eve, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
        vm.warp(block.timestamp + 1 hours); feed.set(feed.answer()); f2.set(3000e8);
        // eve: swaps, crash, try to redeem more than market 2 holds
        uint256 ea = IERC20(st2.aToken).balanceOf(eve);
        vm.prank(eve);
        cov.swap(SwapParams({marketId: mid2, marketParams: mp2, assetIn: AssetType.LEVERAGE, assetOut: AssetType.DEBT, to: eve, amountSpecified: ea / 2, amountLimit: 0, isExactIn: true, data: "", msgValue: 0}));
        f2.set(1);
        uint256 ez = IERC20(st2.zToken).balanceOf(eve);
        vm.prank(eve);
        uint256 out2 = cov.redeem(RedeemParams({marketId: mid2, marketParams: mp2, aTokenAmountIn: 0, zTokenAmountIn: ez, to: eve, minAmountOut: 0, data: "", msgValue: 0}));
        uint256 s1 = _baseSupply() + _feeGrowth();
        uint256 s2 = cov.getMarketState(mid2).baseSupply + cov.getMarketState(mid2).protocolFeeGrowth;
        emit log_named_uint("eve out from market 2", out2);
        assertLe(out2, 1e18, "eve cannot take more than market 2 held");
        assertEq(base.balanceOf(address(cov)), s1 + s2, "balance == sum over markets");
        // alice exits market 1 intact
        uint256 b0 = base.balanceOf(alice);
        _redeem(alice, aa, az);
        emit log_named_uint("alice out from market 1", base.balanceOf(alice) - b0);
        assertGt(base.balanceOf(alice) - b0, 0.99e18);
    }
}
