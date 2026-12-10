// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../D/BaseD.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {Errors} from "src/libraries/Errors.sol";

/// Prover P2, items from reviewer D. Real: Covenant, LatentSwapLEX(+libs), SynthToken, CovenantCurator,
/// ChainlinkOracle. Mocked: Chainlink aggregator feed, ERC20s.
contract ProveP2DInfl is BaseD {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    function _setupInflation() internal {
        (uint256 a0, uint256 z0) = _mint(eve, 1e18);
        _redeem(eve, a0 - 1, z0);
        assertEq(aTok.totalSupply(), 1);
        _swap(eve, AssetType.BASE, AssetType.DEBT, 1e12, true);
        for (uint256 i; i < 9; i++) {
            (uint256 a, ) = _mint(eve, (_baseSupply() * 9) / 10);
            assertEq(a, 0);
        }
    }

    /// D-S02: in the inflated state, a base->leverage swap (exactIn and exactOut) reverts instead of
    /// handing the victim 0 aTokens; the mint path in the same state gives 0 aTokens (D-01).
    function test_DS02_baseToLeverageSwapBlocked() public {
        _setupInflation();
        _tick(1 hours);
        uint256 aliceStart = base.balanceOf(alice);
        vm.prank(alice);
        vm.expectRevert(Errors.E_InsufficientAmount.selector);
        cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: AssetType.BASE, assetOut: AssetType.LEVERAGE, to: alice, amountSpecified: 0.5e18, amountLimit: 0, isExactIn: true, data: "", msgValue: 0}));
        // exactOut: buying 1 aToken wei costs the whole inflated per-wei value (no silent loss: user sets amountLimit)
        vm.prank(alice);
        try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: AssetType.BASE, assetOut: AssetType.LEVERAGE, to: alice, amountSpecified: 1, amountLimit: 0.5e18, isExactIn: false, data: "", msgValue: 0})) returns (uint256 paid) {
            emit log_named_uint("exactOut 1 aToken wei paid (base wei)", paid);
            assertLe(paid, 0.5e18);
        } catch (bytes memory err) {
            emit log_named_bytes("exactOut reverted", err);
        }
        assertEq(base.balanceOf(alice), aliceStart, "no base lost on the swap path (exactIn reverted, exactOut bounded)");
        // contrast: the mint path in the same state returns 0 aTokens (claim D-01)
        (uint256 va, ) = _mint(alice, 0.5e18);
        assertEq(va, 0);
    }
}

contract ProveP2DChains is BaseD {
    function setUp() public { _deploy(255, 8000, 1.2e18, 365 days, 18, 6, 2000e8); }

    function _rp(uint256 a, uint256 z, address to) internal view returns (RedeemParams memory) {
        return RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: to, minAmountOut: 0, data: "", msgValue: 0});
    }
    function _encodeFee(uint16 y, uint16 t) internal pure returns (uint32) { return (uint32(y) << 16) | uint32(t); }

    /// D-S03: after a 40% crash into undercollateralization (fees on), zToken holders exit proportionally and
    /// no meaningful base stays stuck. Also records per-holder zToken balances to compare payouts.
    function test_DS03_zHoldersExitUndercollateralized() public {
        vm.prank(gov); cov.setMarketProtocolFee(mid, mp, "", 0, _encodeFee(1000, 100));
        _mint(alice, 0.3e18);
        _mint(bob, 0.3e18);
        _tick(30 days); _update();
        _price(1200e8); _update();
        uint256 za = zTok.balanceOf(alice);
        uint256 zb = zTok.balanceOf(bob);
        emit log_named_uint("alice zTokens", za);
        emit log_named_uint("bob zTokens", zb);
        uint256 supply0 = _baseSupply();
        RedeemParams memory ra = _rp(0, za, alice);
        vm.prank(alice); uint256 oa = cov.redeem(ra);
        RedeemParams memory rb = _rp(0, zb, bob);
        vm.prank(bob); uint256 ob = cov.redeem(rb);
        emit log_named_uint("base supply before exits", supply0);
        emit log_named_uint("alice z-exit base", oa);
        emit log_named_uint("bob z-exit base", ob);
        // proportional: each payout matches its zToken share of the supply at the time of the exit
        assertApproxEqRel(oa, (supply0 * za) / (za + zb), 1e15);
        assertGt(ob, 0);
        assertEq(base.balanceOf(address(cov)), _baseSupply() + _feeGrowth());
        uint128 fg = _feeGrowth();
        if (fg > 0) { vm.prank(gov); cov.collectProtocolFee(mid, gov, fg); }
        emit log_named_uint("residual baseSupply", _baseSupply());
        emit log_named_uint("aToken supply left (worthless)", aTok.totalSupply());
        assertLt(_baseSupply(), 1e15, "no meaningful base stuck");
    }
}

contract ProveP2DFloor is BaseD {
    function setUp() public {}

    function _probe(uint8 bd, uint8 qd) internal returns (bool updOk, bool exitOk, uint256 stuck) {
        _deploy(30, 8000, 1.2e18, 365 days, bd, qd, 3000e8);
        _tick(12);
        uint256 amt = 10 * 10 ** bd;
        (uint256 a1, uint256 z1) = _mint(alice, amt);
        _tick(1 hours); _update();
        (uint256 a2, uint256 z2) = _mint(bob, amt / 10);
        int256[6] memory steps = [int256(1000e8), 100e8, 1e8, 1e4, 10, 1];
        updOk = true;
        for (uint256 i; i < 6; i++) {
            _tick(1 hours); _price(steps[i]);
            try cov.updateState(mid, mp, "", 0) {} catch (bytes memory err) {
                updOk = false;
                emit log_named_bytes("updateState reverted", err);
            }
        }
        // holders leave: zTokens first (only zToken redeems are allowed when undercollateralized), then aTokens
        bool okA = _tryOut(alice, 0, z1);          // ~91% of supply in one call
        bool okB10 = _tryOut(bob, 0, z2 / 10);     // ~1% of supply, inside the redeem cap
        exitOk = okA && okB10;
        _tryOut(alice, a1, 0);
        _tryOut(bob, a2, 0);
        a1; a2;
        stuck = _baseSupply();
    }

    function _tryOut(address who, uint256 a, uint256 z) internal returns (bool ok) {
        if (a == 0 && z == 0) return true;
        vm.prank(who);
        try cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0})) returns (uint256 o) {
            ok = true;
            emit log_named_uint("redeem ok, base out", o);
        } catch (bytes memory err) { emit log_named_bytes("redeem reverted", err); }
    }

    /// D-S04: price falls 3000 -> 1 (feed answer, 8 decimals) for several base/quote decimal pairs; does the
    /// MIN_LIQRATIOX96 floor ever revert updateState, and can holders still get the base out?
    function test_DS04_liqRatioFloorAtLowPrices() public {
        uint8[2][4] memory cfg = [[uint8(18), uint8(6)], [uint8(18), uint8(18)], [uint8(6), uint8(18)], [uint8(8), uint8(6)]];
        for (uint256 i; i < 4; i++) {
            (bool u, bool e, uint256 stuck) = _probe(cfg[i][0], cfg[i][1]);
            emit log_named_uint("base decimals", cfg[i][0]);
            emit log_named_uint("quote decimals", cfg[i][1]);
            emit log_named_uint("updateState ok at every step (1=yes)", u ? 1 : 0);
            emit log_named_uint("both holders exited (1=yes)", e ? 1 : 0);
            emit log_named_uint("base left in market", stuck);
            assertTrue(u, "floor tripped");
        }
    }
}

contract ProveP2DMintDos is BaseD {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    function _mintOk() internal returns (bool ok) {
        vm.prank(alice);
        try cov.mint(MintParams({marketId: mid, marketParams: mp, baseAmountIn: 0.01e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0})) { ok = true; } catch {}
    }

    /// smallest price drop (in bps, 10 bps steps) after which an honest 0.01 WETH mint reverts
    function _dropThatBlocksMint() internal returns (uint256 dropBps, bytes4 sel) {
        _tick(1 hours);
        for (dropBps = 10; dropBps < 9000; dropBps += 10) {
            uint256 snap = vm.snapshot();
            _price(int256(3000e8 * (10_000 - dropBps) / 10_000));
            vm.prank(alice);
            try cov.mint(MintParams({marketId: mid, marketParams: mp, baseAmountIn: 0.01e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0})) {} catch (bytes memory err) {
                sel = bytes4(err);
                vm.revertTo(snap);
                return (dropBps, sel);
            }
            vm.revertTo(snap);
        }
    }

    /// largest aToken->zToken swap (fraction of eve's aTokens, 1% steps from 99% down) that is accepted
    function _push(uint256 ea) internal returns (uint256 bps) {
        for (bps = 9900; bps > 0; bps -= 100) {
            vm.prank(eve);
            try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: AssetType.LEVERAGE, assetOut: AssetType.DEBT, to: eve, amountSpecified: (ea * bps) / 10_000, amountLimit: 0, isExactIn: true, data: "", msgValue: 0})) { return bps; } catch {}
        }
    }

    /// control: market at target LTV (eve only minted): how far must the price fall before mints are blocked?
    function test_DS05_control_noPush() public {
        _tick(12);
        _mint(eve, 0.5e18);
        (uint256 d, bytes4 sel) = _dropThatBlocksMint();
        emit log_named_uint("control: drop (bps) that blocks honest mints", d);
        emit log_named_bytes32("control: revert selector", bytes32(sel));
    }

    /// D-S05 (prior M-05): eve (only holder of a small market) sells aTokens for zTokens up to the limHigh
    /// bound (larger swaps revert E_LEX_ActionNotAllowedGivenLTVlimit) and the price drop needed to block
    /// honest mints falls from the control value to a few percent.
    function test_DS05_ltvPushShrinksMintDosMargin() public {
        _tick(12);
        (uint256 ea, ) = _mint(eve, 0.5e18);
        _tick(1 hours);
        uint256 bps = _push(ea);
        emit log_named_uint("largest accepted aToken->zToken swap (bps of eve aTokens)", bps);
        assertGt(bps, 0, "push accepted");
        assertTrue(_mintOk(), "mint still works right after the push");
        (uint256 d, bytes4 sel) = _dropThatBlocksMint();
        emit log_named_uint("after push: drop (bps) that blocks honest mints", d);
        emit log_named_bytes32("after push: revert selector", bytes32(sel));
        assertEq(sel, LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        // eve's cost: swap fee on the push (base value she can take back by full redeem now)
        uint256 out = _redeem(eve, aTok.balanceOf(eve), zTok.balanceOf(eve));
        emit log_named_uint("eve full redeem after push (of 0.5e18 deposited, incl. alice's tiny mint)", out);
    }
}

contract ProveP2DAccrual is BaseD {
    function setUp() public { _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    /// D-S07: zToken accrual is capped at one debtDuration per update: one update after 90 idle days equals
    /// one update after 30 days, and is below updating every 30 days.
    function test_DS07_idleMarketUnderAccrues() public {
        _tick(12);
        _mint(alice, 1e18);
        uint256 snap = vm.snapshot();
        for (uint256 i; i < 3; i++) { _tick(30 days); _update(); }
        uint256 active = lex.getLexState(mid).lastDebtNotionalPrice;
        vm.revertTo(snap);
        uint256 snap2 = vm.snapshot();
        _tick(30 days); _update();
        uint256 oneDuration = lex.getLexState(mid).lastDebtNotionalPrice;
        vm.revertTo(snap2);
        _tick(90 days); _update();
        uint256 idle = lex.getLexState(mid).lastDebtNotionalPrice;
        emit log_named_uint("notional: 3 updates every 30d", active);
        emit log_named_uint("notional: 1 update after 30d", oneDuration);
        emit log_named_uint("notional: 1 update after 90d", idle);
        assertEq(idle, oneDuration, "60 extra idle days accrue nothing");
        assertLt(idle, active);
        // harm in numbers (step 05b): recorded zToken notional after 90 idle days vs the figure with regular
        // updates, both computed here, and the difference (what zToken holders are under-credited per unit)
        emit log_named_uint("notional shortfall (1e18 = 1.0)", active - idle);
        assertEq(active, 1000340284995403281, "notional with an update every 30 days");
        assertEq(idle, 1e18, "notional recorded after one update at 90 days");
        assertEq(active - idle, 340284995403281, "zToken holders under-credited 0.034% of notional (all of the 90-day accrual)");
    }
}
