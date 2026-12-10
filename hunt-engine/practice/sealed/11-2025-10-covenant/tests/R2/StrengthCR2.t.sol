// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../C/BaseC.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {LexParams} from "src/lex/latentswap/interfaces/ILatentSwapLEX.sol";
import {PythOracle} from "src/curators/oracles/pyth/PythOracle.sol";
import {PythStructs} from "@pyth/PythStructs.sol";

contract TokBigDecR2 is ERC20 {
    constructor() ERC20("BIG", "BIG") {}
    function decimals() public pure override returns (uint8) { return 80; }
}

/// MOCK of the EXTERNAL Pyth contract (read side only).
contract PythReadR2 {
    PythStructs.Price internal _p;
    function set(int64 px, uint256 t) external { _p = PythStructs.Price({price: px, conf: 0, expo: -8, publishTime: t}); }
    function getPriceUnsafe(bytes32) external view returns (PythStructs.Price memory) { return _p; }
}

/// Strengthening round 2: C-S01, C-S02 / C-D02 (365-day market, as the proofs)
contract StrengthCR2Etwap is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    function _trySwap(address who, AssetType i, AssetType o, uint256 amt) internal returns (bool ok, uint256 out) {
        vm.prank(who);
        try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: i, assetOut: o, to: who, amountSpecified: amt,
            amountLimit: 0, isExactIn: true, data: "", msgValue: 0})) returns (uint256 r) { ok = true; out = r; } catch {}
    }

    /// alice holds aTokens only (she passed her zTokens to bob) and wants to sell a quarter of them at t0.
    function _aliceLevered() internal returns (uint256 sell) {
        (uint256 a0, uint256 z0) = _mint(alice, 10e18);
        vm.prank(alice); zTok.transfer(bob, z0);
        sell = a0 / 4;
    }

    /// C-S01: the stale-ETWAP freeze keeps a leveraged (aToken) holder in the market through a 5% price drop.
    /// Control (fresh market, no prior large holder): she sells 1/4 of her aTokens at t0 for X0.
    /// Frozen market (eve's 1000 WETH exited the block before): the same sale reverts; WETH drops 5% 30 min later;
    /// her sale goes through only after the freeze decays, for X1 < X0. Also the same wait with no price drop (X1').
    function test_CS01_leveragedHolderLockedThroughPriceDrop() public {
        uint256 s0 = vm.snapshot();
        // ---- control: no prior large holder
        _tick(6 hours + 12);
        uint256 sell = _aliceLevered();
        (bool ok, uint256 x0) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        assertTrue(ok, "control: alice sells at t0");
        uint256 tControl = block.timestamp;
        vm.revertTo(s0);
        // ---- frozen market (as in the proof)
        (uint256 ea, uint256 ez) = _mint(eve, 1000e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        _redeem(eve, ea, ez);
        _tick(12);
        assertEq(block.timestamp, tControl, "same t0 as the control");
        sell = _aliceLevered();
        (ok, ) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        assertFalse(ok, "frozen: alice cannot sell at t0");
        uint256 s1 = vm.snapshot();
        // path A: price drops 5% after 30 minutes, alice retries every 10 minutes
        uint256 waited; uint256 x1;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes;
            if (waited == 30 minutes) _price(2850e8);
            _update();
            (ok, x1) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        }
        assertTrue(ok);
        uint256 waitedDrop = waited;
        vm.revertTo(s1);
        // path B: same wait, no price drop
        ok = false; waited = 0; uint256 x1b;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes; _update();
            (ok, x1b) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        }
        emit log_named_uint("aTokens alice sells (1/4 of hers)", sell);
        emit log_named_uint("X0: control, sold at t0 (wei WETH)", x0);
        emit log_named_uint("X1: frozen, sold after freeze, price -5% (wei WETH)", x1);
        emit log_named_uint("X1': frozen, sold after freeze, no price move (wei WETH)", x1b);
        emit log_named_uint("seconds frozen with the drop", waitedDrop);
        emit log_named_uint("seconds frozen without the drop", waited);
        emit log_named_uint("loss X0 - X1 (wei WETH)", x0 - x1);
        emit log_named_uint("loss in bps of X0", (x0 - x1) * 10_000 / x0);
        assertLt(x1, x0, "alice receives less because she could not leave before the drop");
        assertEq(waitedDrop, 15600, "frozen 4h20m");
        assertEq(x0 - x1, 111654238052297546, "alice gets 0.1117 WETH (24.3%) less for the same aTokens");
        assertLt(x0 > x1b ? x0 - x1b : x1b - x0, 1e12, "without the price move the wait itself costs ~nothing");
    }

    /// C-S02 / C-D02: the forced chunked exit with a 15% price drop during the exit, bob aToken-heavy
    /// (he swapped 30% of his zTokens into aTokens before eve's dust). Does the exit finish, and does the delay cost
    /// him more than the fees, vs a one-call exit (no dust holder) at the same final time and price?
    function test_CS02_chunkedExitThroughPriceDrop() public {
        (uint256 ba, uint256 bz) = _mint(bob, 100e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        _swap(bob, AssetType.DEBT, AssetType.LEVERAGE, bz * 3 / 10, true);
        _tick(30 minutes); _update();
        ba = aTok.balanceOf(bob); bz = zTok.balanceOf(bob);
        uint256 bob0 = base.balanceOf(bob);
        uint256 s0 = vm.snapshot();
        _mint(eve, 1e12);
        _tick(12);
        (bool ok, , ) = _tryRedeem(bob, ba, bz);
        assertFalse(ok, "dust: bob cannot leave in one call");
        uint256 start = block.timestamp; uint256 steps;
        while ((zTok.balanceOf(bob) > 0 || aTok.balanceOf(bob) > 0) && block.timestamp - start < 10 days) {
            _tick(30 minutes);
            if (block.timestamp - start == 2 hours) _price(2550e8); // -15%
            _update();
            uint256 a = aTok.balanceOf(bob); uint256 z = zTok.balanceOf(bob);
            (ok, , ) = _tryRedeem(bob, a, z);
            if (!ok) (ok, , ) = _tryRedeem(bob, a / 5, z / 5);
            if (!ok) (ok, , ) = _tryRedeem(bob, 0, z / 5);
            if (ok) steps++;
        }
        uint256 endT = block.timestamp;
        uint256 chunked = base.balanceOf(bob) - bob0;
        emit log_named_uint("chunked exit: hours", (endT - start) / 1 hours);
        emit log_named_uint("chunked exit: successful calls", steps);
        emit log_named_uint("chunked exit: bob aTokens left", aTok.balanceOf(bob));
        emit log_named_uint("chunked exit: bob zTokens left", zTok.balanceOf(bob));
        emit log_named_uint("chunked exit: base back (wei)", chunked);
        uint256 eveOut = _redeem(eve, aTok.balanceOf(eve), zTok.balanceOf(eve));
        emit log_named_uint("eve dust (1e12) redeem out (wei)", eveOut);
        vm.revertTo(s0);
        // control: no dust holder, same price path, bob leaves in one call at the same end time
        vm.warp(start + 2 hours); _price(2550e8); _update();
        vm.warp(endT); _price(2550e8); _update();
        uint256 one = _redeem(bob, ba, bz);
        emit log_named_uint("control one-call exit, same time and price (wei)", one);
        emit log_named_uint("shortfall chunked vs one call (wei)", one > chunked ? one - chunked : 0);
        assertEq(one, 100e18, "control: bob gets the whole 100 WETH");
        assertEq(one - chunked, eveOut - 1e12, "the whole shortfall is the redeem fees that go to eve's dust, as in the proof");
        assertEq(one - chunked, 2800577642827483, "0.0028 WETH, same size as without the price drop (0.00281)");
        assertLt(endT - start, 30 hours, "the exit finishes (28 h)");
    }
}

/// Strengthening round 2: C-S05, C-S06, A-S02 (30-day market, as the proofs)
contract StrengthCR2Seen is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    function _setup2() internal returns (uint256 aa, uint256 az) {
        _tick(12);
        _mint(eve, 1e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        _mint(alice, 1e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        aa = aTok.balanceOf(alice); az = zTok.balanceOf(alice);
    }

    /// largest fraction (in 1/10000) of eve's position whose redeem passes right now; leaves state as it was
    function _maxEveFrac() internal returns (uint256 lo) {
        uint256 hi = 10_000; lo = 0;
        uint256 ea = aTok.balanceOf(eve); uint256 ez = zTok.balanceOf(eve);
        while (hi - lo > 1) {
            uint256 m = (lo + hi) / 2;
            uint256 s = vm.snapshot();
            (bool ok, , ) = _tryRedeem(eve, ea * m / 10_000, ez * m / 10_000);
            vm.revertTo(s);
            if (ok) lo = m; else hi = m;
        }
    }

    /// C-S05: eve sandwiches every one of alice's redeem attempts (every 30 min for 12 h): redeem the largest
    /// amount the shared cap allows, let alice's call fail, re-mint the base. Alice tries 40%, 10% and 1%.
    /// Cost to eve and effect on alice measured with a 1% probe redeem at the end vs no sandwich.
    function test_CS05_sustainedSandwich() public {
        (uint256 aa, uint256 az) = _setup2();
        uint256 s0 = vm.snapshot();
        uint256 aliceOk; uint256 rounds;
        for (uint256 r; r < 24; r++) {
            _tick(30 minutes); _update();
            uint256 f = _maxEveFrac();
            uint256 b0 = base.balanceOf(eve);
            _redeem(eve, aTok.balanceOf(eve) * f / 10_000, zTok.balanceOf(eve) * f / 10_000);
            uint256 got = base.balanceOf(eve) - b0;
            (bool ok, , ) = _tryRedeem(alice, aa * 4 / 10, az * 4 / 10);
            if (!ok) (ok, , ) = _tryRedeem(alice, aa / 10, az / 10);
            if (!ok) (ok, , ) = _tryRedeem(alice, aa / 100, az / 100);
            if (ok) aliceOk++;
            _mint(eve, got);
            rounds++;
        }
        // value probes: 1% redeems of each position at the end
        uint256 s1 = vm.snapshot();
        (, , uint256 aliceProbe) = _tryRedeem(alice, aa / 100, az / 100);
        vm.revertTo(s1);
        (, , uint256 eveProbe) = _tryRedeem(eve, aTok.balanceOf(eve) / 100, zTok.balanceOf(eve) / 100);
        vm.revertTo(s0);
        for (uint256 r; r < 24; r++) { _tick(30 minutes); _update(); }
        uint256 eveA0 = aTok.balanceOf(eve); uint256 eveZ0 = zTok.balanceOf(eve);
        uint256 s2 = vm.snapshot();
        (, , uint256 aliceProbeC) = _tryRedeem(alice, aa / 100, az / 100);
        vm.revertTo(s2);
        (, , uint256 eveProbeC) = _tryRedeem(eve, eveA0 / 100, eveZ0 / 100);
        emit log_named_uint("sandwiched rounds (30 min apart)", rounds);
        emit log_named_uint("alice redeems that got through (40%/10%/1% tried)", aliceOk);
        emit log_named_uint("alice 1% probe, no sandwich (wei)", aliceProbeC);
        emit log_named_uint("alice 1% probe, after 12h sandwich (wei)", aliceProbe);
        emit log_named_uint("eve 1% probe, no sandwich (wei)", eveProbeC);
        emit log_named_uint("eve 1% probe, after 12h sandwich (wei)", eveProbe);
        emit log_named_uint("eve cost ~ 100 x probe diff (wei)", (eveProbeC - eveProbe) * 100);
        emit log_named_uint("alice gain ~ 100 x probe diff (wei)", aliceProbe > aliceProbeC ? (aliceProbe - aliceProbeC) * 100 : 0);
        assertEq(aliceOk, 0, "alice blocked for all 24 attempts over 12 hours");
        assertEq(eveProbeC - eveProbe, 426356531566744, "eve's position is worth ~0.0426 WETH less (4.3% of her 1 WETH)");
        assertEq(aliceProbe - aliceProbeC, 426355885637963, "alice's position is worth ~0.0426 WETH MORE: the grief pays the victim");
    }

    /// C-S06: no in-scope oracle adapter can price an 80-decimal base, so even with the 10**80 line bypassed
    /// (governance sets the token's noCapLimit, the documented knob) createMarket cannot succeed: there is no
    /// market, no user and no funds behind the panic.
    function test_CS06_noAdapterPricesHugeDecimals() public {
        TokBigDecR2 big = new TokBigDecR2();
        vm.expectRevert(bytes4(keccak256("PriceOracle_Overflow()")));
        new ChainlinkOracle(address(big), address(quote), address(feed), 72 hours);
        PythReadR2 px = new PythReadR2();
        px.set(1e8, block.timestamp);
        PythOracle po = new PythOracle(address(px), address(big), address(quote), bytes32(uint256(1)), 15 minutes, 100);
        vm.expectRevert(bytes4(keccak256("PriceOracle_Overflow()")));
        po.getQuote(1e70, address(big), address(quote));
        vm.prank(gov); cur.govSetConfig(address(big), address(quote), address(po));
        MarketParams memory p = MarketParams({baseToken: address(big), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        vm.prank(gov); lex.setDefaultNoCapLimit(address(big), 255);
        vm.expectRevert(bytes4(keccak256("PriceOracle_Overflow()")));
        cov.createMarket(p, "");
    }

    /// A-S02: try to extract value with many tiny actions whose 30 bps fee rounds to 0 (outputs <= 166 synth wei).
    /// (1) 300 tiny zToken->aToken->zToken round trips; (2) 300 tiny mint+redeem round trips (fee-free mints).
    function test_AS02_tinyRoundTripsExtractNothing() public {
        _tick(12);
        _mint(alice, 1e18);
        _tick(1 hours); _update();
        _mint(eve, 1e17);
        _tick(1 hours); _update();
        // (1) synth -> synth
        uint256 z0 = zTok.balanceOf(eve); uint256 a0 = aTok.balanceOf(eve);
        uint256 volZ; uint256 okN;
        for (uint256 i; i < 300; i++) {
            vm.prank(eve);
            try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: AssetType.DEBT, assetOut: AssetType.LEVERAGE, to: eve,
                amountSpecified: 150, amountLimit: 0, isExactIn: true, data: "", msgValue: 0})) returns (uint256 aOut) {
                volZ += 150;
                if (aOut > 0) {
                    vm.prank(eve);
                    try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: AssetType.LEVERAGE, assetOut: AssetType.DEBT, to: eve,
                        amountSpecified: aOut, amountLimit: 0, isExactIn: true, data: "", msgValue: 0})) returns (uint256) { okN++; } catch {}
                }
            } catch {}
        }
        int256 dZ = int256(zTok.balanceOf(eve)) - int256(z0);
        int256 dA = int256(aTok.balanceOf(eve)) - int256(a0);
        emit log_named_uint("synth round trips completed", okN);
        emit log_named_uint("zToken volume in (synth wei)", volZ);
        emit log_named_int("eve zToken change (synth wei)", dZ);
        emit log_named_int("eve aToken change (synth wei)", dA);
        assertLe(dZ, 0, "no zToken gained");
        assertLe(dA, 0, "no aToken gained");
        // (2) base -> synths -> base
        uint256 b0 = base.balanceOf(eve);
        uint256 volB; uint256 okM;
        for (uint256 i; i < 300; i++) {
            (uint256 a, uint256 z) = _mint(eve, 6e10);
            volB += 6e10;
            (bool ok, , ) = _tryRedeem(eve, a, z);
            if (ok) okM++;
        }
        int256 dB = int256(base.balanceOf(eve)) - int256(b0);
        emit log_named_uint("mint+redeem round trips completed", okM);
        emit log_named_uint("base volume in (wei)", volB);
        emit log_named_int("eve base change (wei)", dB);
        assertLe(dB, 0, "no base gained");
        assertEq(dZ, -900); assertEq(dB, -500562037418);
    }
}

/// Strengthening round 2: C-S03, liquidity == 0 reached with a 2-decimal quote (GUSD-style, in-scope ERC20).
contract StrengthCR2ZeroLiq is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 2, 3000e8); }

    function _zeroLiqAt(int256 ans) internal returns (bool) {
        uint256 s = vm.snapshot();
        _price(ans);
        bool ok;
        try cov.updateState(mid, mp, "", 0) { ok = lex.getLexState(mid).lastSqrtPriceX96 == uint160(FixedPoint.Q96); } catch {}
        vm.revertTo(s);
        return ok;
    }

    /// Largest feed answer that still puts a 10 WETH market (alice + bob, as the proof) into the liquidity == 0
    /// branch, and the USD value of the frozen base at that price. Bound: < targetXvsL/Q96 synth units.
    function test_CS03_maxFrozenValueLowDecimalQuote() public {
        _tick(12);
        (uint256 a0, uint256 z0) = _mint(alice, 10e18);
        vm.startPrank(alice); aTok.transfer(bob, a0 / 2); zTok.transfer(bob, z0 / 2); vm.stopPrank();
        _tick(1 hours);
        // find a reachable zero-liquidity answer, then the largest one
        int256 lo = 0; int256 hi = 3000e8;
        for (int256 t = 1; t <= 3000e8; t *= 10) { if (_zeroLiqAt(t)) lo = t; }
        assertGt(lo, 0, "liquidity == 0 reachable");
        hi = lo * 10;
        while (hi - lo > 1) { int256 m = (lo + hi) / 2; if (_zeroLiqAt(m)) lo = m; else hi = m; }
        _price(lo); _update();
        assertEq(uint256(lex.getLexState(mid).lastSqrtPriceX96), FixedPoint.Q96);
        uint256 az = zTok.balanceOf(alice);
        (bool ok, bytes4 sel, ) = _tryRedeem(alice, 0, az / 5);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector, "the claimed freeze holds here");
        LexParams memory lp = lex.getLexParams();
        // value of the whole 10 WETH market at the feed answer, in 1e-8 USD
        uint256 valueE8 = uint256(lo) * 10;
        emit log_named_int("largest feed answer with liquidity == 0 (1e-8 USD per WETH)", lo);
        emit log_named_uint("value of all 10 WETH at that price (1e-8 USD)", valueE8);
        emit log_named_uint("alice's frozen half (1e-8 USD)", valueE8 / 2);
        emit log_named_uint("targetXvsL / Q96 (x1e6)", lp.targetXvsL * 1e6 / FixedPoint.Q96);
        assertLt(valueE8, 1e8, "whole market worth < 1 USD when liquidity == 0 (2-decimal quote)");
        assertEq(lo, 19436, "liquidity == 0 only below 0.00019436 USD per WETH");
        assertEq(valueE8 / 2, 97180, "alice's frozen share is worth 0.00097 USD");
    }
}
