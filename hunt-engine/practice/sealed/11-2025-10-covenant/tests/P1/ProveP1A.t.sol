// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../A/BaseA.sol";
import {UtilsLib} from "src/libraries/Utils.sol";
import {IERC20Metadata} from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {DebtMath} from "src/lex/latentswap/libraries/DebtMath.sol";
import {PercentageMath} from "@aave/libraries/math/PercentageMath.sol";

/// base token whose name() is fine but symbol() returns a malformed ABI string (offset 0x20, length 0xffffffff)
contract BadSymTokP1 is ERC20 {
    constructor() ERC20("Bad", "BAD") {}
    function symbol() public pure override returns (string memory) {
        assembly { mstore(0, 0x20) mstore(0x20, 0xffffffff) return(0, 64) }
    }
}

/// Prover P1, reviewer-A seen items (protocol level, real Covenant/LEX/Curator/ChainlinkOracle)
contract ProveP1A is BaseA {
    function setUp() public { _deploy(0, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    function upd() public { vm.prank(eve); cov.updateState(mid, mp, "", 0); }
    function extRedeem(address w, uint256 a, uint256 z) external returns (uint256) { return _redeem(w, a, z); }
    function extMint(address w, uint256 x) external returns (uint256 a, uint256 z) { return _mint(w, x); }
    function extSwap(address w, AssetType i, AssetType o, uint256 amt) external returns (uint256) { return _swap(w, i, o, amt, true); }

    // ---------------- A-S02: fee deduction rounds half-up (user-favourable) ----------------
    function test_AS02_feeRoundsHalfUp() public {
        uint256 n = 24;
        uint256[] memory a0 = new uint256[](n); uint256[] memory z0 = new uint256[](n);
        _deploy(0, 8000, 1.2e18, 30 days, 18, 6, 3000e8);
        for (uint256 i; i < n; i++) { uint256 s = vm.snapshot(); (a0[i], z0[i]) = _mint(eve, 1e18 + i * 7777); vm.revertTo(s); }
        _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8);
        uint256 roundedUp; uint256 extra;
        for (uint256 i; i < n; i++) {
            uint256 s = vm.snapshot(); (uint256 a30, uint256 z30) = _mint(eve, 1e18 + i * 7777); vm.revertTo(s);
            assertEq(a30, (a0[i] * 9970 + 5000) / 10000, "aToken fee = half-up");
            assertEq(z30, (z0[i] * 9970 + 5000) / 10000, "zToken fee = half-up");
            if (a30 > (a0[i] * 9970) / 10000) { roundedUp++; extra += a30 - (a0[i] * 9970) / 10000; }
            if (z30 > (z0[i] * 9970) / 10000) { roundedUp++; extra += z30 - (z0[i] * 9970) / 10000; }
        }
        emit log_named_uint("outputs rounded up (of 48)", roundedUp);
        emit log_named_uint("extra synth wei to user", extra);
        assertGt(roundedUp, 0);
        // harm in numbers (step 05b): protocol under-collects fee by at most 1 synth wei per output; dust
        assertEq(roundedUp, 24, "24 of 48 outputs rounded in the user's favour");
        assertEq(extra, 24, "protocol loses 24 synth wei of fee across 24 mints of ~1 WETH (1 wei per rounded output)");
        // tiny action: 1 wei pre-fee output is not charged at all
        assertEq(PercentageMath.percentMul(1, 9970), 1);
    }

    // ---------------- A-S03: SafeMetadata malformed symbol -> createMarket raw revert ----------------
    function test_AS03_malformedSymbolRevertsCreateMarket() public {
        BadSymTokP1 bad = new BadSymTokP1();
        MockFeedA f2 = new MockFeedA(); f2.set(1e8);
        ChainlinkOracle o2 = new ChainlinkOracle(address(bad), address(quote), address(f2), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(bad), address(quote), address(o2));
        MarketParams memory q = MarketParams({baseToken: address(bad), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        vm.prank(eve);
        try cov.createMarket(q, "") { fail(); } catch (bytes memory e) {
            emit log_named_bytes("revert data", e);
            assertEq(e.length, 0, "raw abi.decode revert, not E_LEX_BaseAssetNotERC20");
        }
    }

    // ---------------- A-S06: owner changes a live market's protocol fee ----------------
    function test_AS06_ownerChangesLiveFee() public {
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        uint256 s = vm.snapshot();
        _tick(30 days);
        uint256 outNoFee = _redeem(alice, a, z);
        vm.revertTo(s);
        vm.prank(gov); cov.setMarketProtocolFee(mid, mp, "", 0, UtilsLib.encodeFee(3000, 500));
        _tick(30 days);
        uint256 outFee = _redeem(alice, a, z);
        emit log_named_uint("redeem out, fee unchanged", outNoFee);
        emit log_named_uint("redeem out, fee raised  ", outFee);
        emit log_named_uint("protocol fee taken      ", cov.getMarketState(mid).protocolFeeGrowth);
        assertLt(outFee, outNoFee);
        // harm in numbers (step 05b): alice's 100 WETH position pays this to the protocol after the owner's live fee change
        assertEq(outNoFee, 100e18, "fee unchanged: alice gets her 100 WETH back");
        assertEq(outNoFee - outFee, 410958904113927410, "alice loses 0.410958904113927410 WETH over 30 days");
        assertEq(cov.getMarketState(mid).protocolFeeGrowth, outNoFee - outFee, "protocol fee growth equals alice's loss");
        assertEq((outNoFee - outFee) * 10_000 / 100e18, 41, "loss = 41 bps of alice's 100 WETH deposit in 30 days");
    }

    // ---------------- A-S07: duration 360d labelled "0Y" ----------------
    function test_AS07_durStrZeroYears() public {
        _dur = 360 days; _deployCore();
        string memory nm = IERC20Metadata(address(aTok)).name();
        emit log(nm);
        assertEq(keccak256(bytes(nm)), keccak256(bytes("WETH x5 Leverage Coin (USDC/0Y)")));
    }

    // ---------------- A-S08: above limMax the workout makes interest NEGATIVE (comment says ever higher positive) ----------------
    function test_AS08_workoutRateIsNegative() public {
        _mint(alice, 100e18); _tick(1 days);
        uint256 s = vm.snapshot();
        _price(2520e8); upd(); // sqrtP above limMax, not undercollateralized
        uint256 n0 = lex.getLexState(mid).lastDebtNotionalPrice;
        _tick(1 days); upd();
        uint256 n1 = lex.getLexState(mid).lastDebtNotionalPrice;
        vm.revertTo(s);
        _price(2700e8); upd(); // between limHigh and limMax: no workout
        uint256 c0 = lex.getLexState(mid).lastDebtNotionalPrice;
        _tick(1 days); upd();
        uint256 c1 = lex.getLexState(mid).lastDebtNotionalPrice;
        emit log_named_uint("above limMax: notional day0", n0); emit log_named_uint("above limMax: notional day1", n1);
        emit log_named_uint("below limMax: notional day0", c0); emit log_named_uint("below limMax: notional day1", c1);
        assertLt(n1, n0, "zToken notional falls: negative rate when workout active");
        assertLt(n1, c1, "workout pushes the rate further NEGATIVE, not higher positive");
        emit log_named_uint("1-day ln-rate drop from workout (WAD, approx)", (c1 - n1) * 1e18 / c1);
        // harm in numbers (step 05b): zToken holders' recorded notional vs the figure without the workout (which the comment says should be higher)
        assertEq(n0, 1e18, "notional at the start of the day");
        assertEq(c1, 999840084923515251, "notional after 1 day without workout (between limHigh and limMax)");
        assertEq(n1, 997109474769271473, "notional after 1 day with workout (above limMax)");
        assertEq(c1 - n1, 2730610154243778, "zToken holders lose 0.002731 per 1.0 notional in one day to the workout");
        assertEq((c1 - n1) * 1_000_000 / c1, 2731, "= 2731 ppm (0.27%) of zToken notional per day");
        assertEq((1e18 - n1) * 1_000_000 / 1e18, 2890, "total 1-day zToken notional drop = 2890 ppm (0.29%)");
    }

    // ---------------- A-S09: above limHigh aToken exits blocked; redeem cap blocks full exit with a dust holder ----------------
    function test_AS09_highLtvExitBlocked() public {
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        _tick(1 days);
        _mint(bob, 1e15); // dust holder
        _tick(1 days);
        _price(2700e8); upd(); // above limHigh
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        this.extRedeem(alice, a, 0);
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        this.extSwap(alice, AssetType.LEVERAGE, AssetType.BASE, a / 10);
        vm.expectRevert(LSErrors.E_LEX_RedeemCapExceeded.selector);
        this.extRedeem(alice, a, z);
        // harm in numbers (step 05b), frozen funds: an aToken-only holder (alice after selling her zTokens to bob) has every exit path blocked
        {
            uint256 s0 = vm.snapshot();
            vm.prank(alice); zTok.transfer(bob, z);
            vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
            this.extRedeem(alice, a, 0);
            vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
            this.extRedeem(alice, a / 1000, 0);
            vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
            this.extSwap(alice, AssetType.LEVERAGE, AssetType.BASE, a / 1000);
            vm.expectRevert();
            this.extSwap(alice, AssetType.LEVERAGE, AssetType.DEBT, a / 1000);
            vm.expectRevert();
            this.extSwap(alice, AssetType.BASE, AssetType.DEBT, 1e18); // cannot buy zTokens to unlock a joint redeem
            assertEq(aTok.balanceOf(alice), a, "alice's whole aToken position (100% of her aTokens) is frozen while LTV is above limHigh");
            vm.revertTo(s0);
        }
        // what alice can get out in one call: ~1/4 of the market
        uint256 out = this.extRedeem(alice, a / 4, z / 4);
        assertEq(out, 24999999998905262164, "one call releases 24.999999998905 WETH of alice's 100 WETH (25%)");
        vm.expectRevert(LSErrors.E_LEX_RedeemCapExceeded.selector);
        this.extRedeem(alice, a / 4, z / 4); // a second quarter in the same block is refused
        { uint256 s1 = vm.snapshot(); _tick(1 days);
          vm.expectRevert(LSErrors.E_LEX_RedeemCapExceeded.selector);
          this.extRedeem(alice, a / 4, z / 4); // and still refused a day later at the same price
          vm.revertTo(s1); }
        assertEq(100e18 - out, 75000000001094737836, "75.000000001 WETH (75%) of alice's deposit stays held back by the redeem cap");
        emit log_named_uint("alice base in market", 100e18);
        emit log_named_uint("max single exit (1/4 of position)", out);
        emit log_named_uint("base left after", _baseSupply());
        // after the LTV drops (z redeemed / price recovers) aToken exits work again
        _price(3000e8); _tick(1 days);
        uint256 out2 = this.extRedeem(alice, aTok.balanceOf(alice) / 4, 0);
        assertGt(out2, 0);
    }

    // ---------------- A-S10: floored aDex as share denominator ----------------
    // (mints are blocked above limHigh with E_LEX_ActionNotAllowedGivenLTVlimit, so near-edge tiny aDex is unreachable for buyers;
    //  tiny markets below limHigh are probed instead)
    /// A-S10 probe: tiny markets (small aDex) below limHigh; eve mints then redeems; does eve gain / alice lose?
    /// returns r[0]=completed, r[1]=eve gain, r[2]=alice loss vs control (state is reverted, values kept in memory)
    function _cycle(uint256 px, uint256 x, uint256 aA, uint256 zA) internal returns (uint256[3] memory r) {
        uint256 s = vm.snapshot();
        _price(int256(px));
        uint256 sA = vm.snapshot();
        uint256 aliceCtl; try this.extRedeem(alice, aA, zA) returns (uint256 o) { aliceCtl = o; } catch {}
        vm.revertTo(sA);
        uint256 b0 = base.balanceOf(eve);
        try this.extMint(eve, x) returns (uint256 a, uint256 z) {
            try this.extRedeem(eve, a, z) {
                r[0] = 1;
                uint256 b1 = base.balanceOf(eve);
                if (b1 > b0) r[1] = b1 - b0;
                uint256 aliceAfter; try this.extRedeem(alice, aA, zA) returns (uint256 o) { aliceAfter = o; } catch {}
                if (aliceCtl > aliceAfter) r[2] = aliceCtl - aliceAfter;
            } catch {}
        } catch {}
        vm.revertTo(s);
    }
    function test_AS10_tinyMarketGrid() public {
        quote = new TokA("USDC", 18);
        feed.set(3000e8);
        _deployCore();
        _users();
        uint256[4] memory seeds = [uint256(3), 10, 100, 1000];
        uint256[3] memory agg;
        for (uint256 k; k < 4; k++) {
            uint256 s0 = vm.snapshot();
            _mint(alice, seeds[k]);
            _tick(1 hours);
            (uint256 aA, uint256 zA) = (aTok.balanceOf(alice), zTok.balanceOf(alice));
            for (uint256 i; i < 8; i++) {
                for (uint256 e; e < 3; e++) {
                    uint256[3] memory r = _cycle(2750e8 + i * 50e8, e == 0 ? 1 : e == 1 ? seeds[k] : 1e6, aA, zA);
                    agg[0] += r[0]; if (r[1] > agg[1]) agg[1] = r[1]; if (r[2] > agg[2]) agg[2] = r[2];
                }
            }
            vm.revertTo(s0);
        }
        emit log_named_uint("mint+redeem cycles completed (of 96)", agg[0]);
        emit log_named_uint("max eve gain wei", agg[1]);
        emit log_named_uint("max alice loss wei vs control", agg[2]);
        assertGt(agg[0], 0);
        assertEq(agg[1], 0, "eve gains");
    }

    // ---------------- A-S11: ETWAP truncated exp -> exact doubling never allowed ----------------
    function test_AS11_etwapRetentionAndExactDouble() public {
        _mint(alice, 100e18);
        uint256 inv1d = DebtMath.calculateApproxExponentialUpdate(693147180559945331, 1 days, 30 minutes);
        emit log_named_uint("1/retained after 1 day (taylor)", inv1d / 1e27);
        assertLt(inv1d / 1e27, 1 << 48, "retains far more than 2^-48");
        _tick(1 days); upd();
        uint256 etwap = lex.getLexState(mid).lastETWAPBaseSupply;
        uint256 bs = _baseSupply();
        emit log_named_uint("baseSupply", bs); emit log_named_uint("etwap after 1 day", etwap);
        assertLt(etwap, bs);
        vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector);
        this.extMint(eve, bs);
        // still not after a year of inactivity
        _tick(365 days); upd();
        etwap = lex.getLexState(mid).lastETWAPBaseSupply; bs = _baseSupply();
        emit log_named_uint("etwap after 1 more year", etwap); emit log_named_uint("baseSupply", bs);
        vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector);
        this.extMint(eve, bs);
        this.extMint(eve, bs - (bs - etwap) * 2 - 1);
    }
}
