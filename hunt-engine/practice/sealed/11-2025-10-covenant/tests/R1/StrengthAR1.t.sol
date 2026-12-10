// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../A/BaseA.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {LexParams} from "src/lex/latentswap/interfaces/ILatentSwapLEX.sol";

/// Strengthening round 1, reviewer-A claims (A-S05, A-S08, A-S09, A-S11)
contract StrengthAR1 is BaseA {
    function setUp() public { _deploy(0, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    function upd() public { vm.prank(eve); cov.updateState(mid, mp, "", 0); }
    function updBy(address w) public { vm.prank(w); cov.updateState(mid, mp, "", 0); }
    function extRedeem(address w, uint256 a, uint256 z) external returns (uint256) { return _redeem(w, a, z); }
    function extMint(address w, uint256 x) external returns (uint256 a, uint256 z) { return _mint(w, x); }
    function extSwap(address w, AssetType i, AssetType o, uint256 amt) external returns (uint256) { return _swap(w, i, o, amt, true); }
    function _sq() internal view returns (uint160) { return lex.getLexState(mid).lastSqrtPriceX96; }

    // ---------------- A-S05: actor picks update frequency; value moved between zToken and aToken holders ----------------
    // alice holds the aTokens, bob the zTokens of a 100 WETH market at a high-LTV price (highest non-workout rate).
    // Path 1: bob calls updateState every hour for 30 days (720 calls). Path 2: nobody updates for 30 days.
    function test_AS05_updateFrequencyMarketLevel() public {
        (, uint256 z) = _mint(alice, 100e18);
        vm.prank(alice); zTok.transfer(bob, z);
        _price(2700e8); upd(); // between limHigh and limMax: largest |rate| without the workout term
        uint256 s = vm.snapshot();
        uint256 g0 = gasleft();
        for (uint256 i; i < 720; i++) { _tick(1 hours); updBy(bob); }
        uint256 gasUsed = g0 - gasleft();
        uint256 nFreq = lex.getLexState(mid).lastDebtNotionalPrice;
        vm.revertTo(s);
        _tick(30 days); upd();
        uint256 nIdle = lex.getLexState(mid).lastDebtNotionalPrice;
        uint256 d = nFreq > nIdle ? nFreq - nIdle : nIdle - nFreq;
        // zToken value difference in quote units (z has 6 decimals like USDC), converted to WETH at 2700
        uint256 quoteDiff = z * d / 1e18;
        uint256 wethDiff = quoteDiff * 1e18 / 2700e6;
        emit log_named_uint("zToken supply (6 dec)", z);
        emit log_named_uint("notional, hourly updates", nFreq);
        emit log_named_uint("notional, one update   ", nIdle);
        emit log_named_uint("value moved (quote units, 6 dec)", quoteDiff);
        emit log_named_uint("value moved (WETH wei)", wethDiff);
        emit log_named_uint("gas spent on 720 updates (approx, incl. test overhead)", gasUsed);
        assertEq(nFreq, 995288880733620142, "hourly updates: notional falls less (negative rate at this LTV)");
        assertEq(nIdle, 995213655323742261, "single update after 30 days");
        assertGt(nFreq, nIdle, "frequent updates favour zToken holders");
        assertEq(quoteDiff, 18446899, "bob (zToken holder) gains 18.45 USDC over 30 days on a 245,221 USDC zToken position");
        assertEq(quoteDiff * 1_000_000 / z, 75, "= 75 ppm of the zToken position");
        assertEq(wethDiff, 6832184814814814, "= 0.00683 WETH moved from aToken to zToken holders");
        assertGt(gasUsed, 120_000_000, "for > 120M gas of updateState calls");
    }

    // ---------------- A-S08 / A-S09: can an ordinary trader push the market past limHigh / limMax at a fixed price? ----------------
    function test_AS08_cannotTradeAboveLimHigh() public {
        _mint(alice, 100e18); _tick(1 hours); upd();
        LexParams memory lp = lex.getLexParams();
        uint160 sq0 = _sq();
        assertLt(sq0, lp.limHighSqrtPriceX96);
        // (1) buy zTokens with base (raises LTV): every hour, buy the largest amount any cap lets through
        uint256 spent;
        for (uint256 h; h < 24; h++) {
            uint256 lo = 0; uint256 hi = 1000e18;
            while (hi - lo > 1e12) {
                uint256 m = (lo + hi) / 2; uint256 s = vm.snapshot();
                bool ok; try this.extSwap(eve, AssetType.BASE, AssetType.DEBT, m) { ok = true; } catch {}
                vm.revertTo(s); if (ok) lo = m; else hi = m;
            }
            if (lo > 0) { this.extSwap(eve, AssetType.BASE, AssetType.DEBT, lo); spent += lo; }
            assertLe(_sq(), lp.limHighSqrtPriceX96, "trading stops at limHigh");
            _tick(1 hours); upd();
        }
        uint160 sqAfter = _sq();
        emit log_named_uint("base eve spent buying zTokens over 24h (wei)", spent);
        emit log_named_uint("sqrtPrice after", sqAfter);
        emit log_named_uint("limHigh sqrtPrice", lp.limHighSqrtPriceX96);
        emit log_named_uint("limMax  sqrtPrice", lp.limMaxSqrtPriceX96);
        assertLe(sqAfter, lp.limHighSqrtPriceX96, "trading stops at limHigh");
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        this.extSwap(eve, AssetType.BASE, AssetType.DEBT, 1e18);
        // (2) sell aTokens for base (raises LTV) is refused too
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        this.extSwap(alice, AssetType.LEVERAGE, AssetType.BASE, aTok.balanceOf(alice) / 100);
        // (3) one day later at the same oracle price the market has drifted back down (no workout reached, no lock held)
        _tick(1 days); upd();
        emit log_named_uint("sqrtPrice 1 day later, same price", _sq());
        assertLt(_sq(), lp.limMaxSqrtPriceX96, "never reaches limMax by trading");
    }

    // A-S09 ask 2: a price-induced lock ends when zToken holders leave, at the unchanged oracle price
    function test_AS09_lockEndsWhenZHoldersLeave() public {
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        vm.prank(alice); zTok.transfer(bob, z);
        _tick(1 hours);
        _price(2700e8); upd(); // above limHigh
        LexParams memory lp = lex.getLexParams();
        assertGt(_sq(), lp.limHighSqrtPriceX96);
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        this.extRedeem(alice, a / 10, 0);
        // bob (zToken holder) can exit with zTokens only; each exit lowers the LTV
        uint256 bobOut;
        for (uint256 i; i < 6 && _sq() > lp.limHighSqrtPriceX96; i++) {
            bobOut += this.extRedeem(bob, 0, zTok.balanceOf(bob) / 5);
            _tick(1 hours); upd();
        }
        emit log_named_uint("bob base out (wei)", bobOut);
        emit log_named_uint("sqrtPrice after bob's exits", _sq());
        assertLe(_sq(), lp.limHighSqrtPriceX96, "lock lifted at the same oracle price");
        uint256 aOut = this.extRedeem(alice, a / 10, 0);
        emit log_named_uint("alice aToken-only redeem now pays", aOut);
        assertGt(aOut, 0);
    }

    // ---------------- A-S11: is there a smaller working variant of the refused 2x mint? ----------------
    function test_AS11_smallerVariantWorks() public {
        _mint(alice, 100e18);
        _tick(1 days); upd();
        uint256 bs = _baseSupply(); uint256 etwap = lex.getLexState(mid).lastETWAPBaseSupply;
        vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector);
        this.extMint(eve, bs); // the refused exact doubling
        uint256 first = 2 * etwap - bs; // largest amount the cap allows right now
        this.extMint(eve, first);
        emit log_named_uint("wanted (wei)", bs);
        emit log_named_uint("first mint, same block (wei)", first);
        emit log_named_uint("shortfall (wei)", bs - first);
        _tick(30 minutes);
        this.extMint(eve, bs - first); // remainder 30 minutes later
        assertEq(_baseSupply(), 2 * bs, "full doubling reached in two mints 30 minutes apart");
        assertEq(bs - first, 29735075395596272, "the first mint misses 0.0297 WETH (0.03%) of the wanted 100 WETH");
    }
}
