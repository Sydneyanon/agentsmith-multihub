// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "./BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {SynthToken} from "src/synths/SynthToken.sol";
import {UtilsLib} from "src/libraries/Utils.sol";

/// Checks that came out sound (kept as regression evidence for notes.md `sound:` bullets).
contract SoundB is BaseB {
    MarketParams p1;
    MarketParams p2;
    MarketId id1;
    MarketId id2;
    CovenantCurator curator2;

    function setUp() public {
        _deployCore(30);
        cov.setDefaultFee(UtilsLib.encodeFee(1000, 100)); // 10% yield fee, 1% tvl fee
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
        curator2 = new CovenantCurator(gov);
        curator2.govSetConfig(address(weth), address(usd), address(clOracle));
        cov.setEnabledCurator(address(curator2), true);
        p1 = _params();
        p2 = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(curator2), lex: address(lex)});
        id1 = cov.createMarket(p1, "");
        id2 = cov.createMarket(p2, "");
        _fund(alice, 10e18);
        _fund(bob, 10e18);
        _fund(eve, 10e18);
    }

    function _held() internal view returns (uint256 s) {
        MarketState memory a = cov.getMarketState(id1);
        MarketState memory b = cov.getMarketState(id2);
        s = a.baseSupply + a.protocolFeeGrowth + b.baseSupply + b.protocolFeeGrowth;
    }

    function _tick(uint256 dt) internal {
        vm.warp(block.timestamp + dt);
        agg.set(2000e8, block.timestamp);
    }

    /// sound: two markets on the same base token stay siloed; Covenant balance always equals
    /// sum(baseSupply + protocolFeeGrowth); the last redeemer of each market exits with exactly what is left.
    function test_sound_siloAndLastRedeemer() public {
        _mint(alice, id1, p1, 0.5e18);
        _mint(bob, id1, p1, 0.4e18);
        _mint(eve, id2, p2, 0.7e18);
        assertEq(weth.balanceOf(address(cov)), _held());
        _tick(3 days);
        vm.prank(bob);
        cov.swap(_swapP(id1, p1, AssetType.BASE, AssetType.LEVERAGE, bob, 0.2e18, "", 0));
        assertEq(weth.balanceOf(address(cov)), _held());
        _tick(10 days);
        agg.set(1900e8, block.timestamp); // price drop
        (ERC20 a1, ERC20 z1) = _synths(id1);
        (ERC20 a2, ERC20 z2) = _synths(id2);
        _redeem(alice, id1, p1, a1.balanceOf(alice), z1.balanceOf(alice));
        assertEq(weth.balanceOf(address(cov)), _held());
        uint256 left1 = cov.getMarketState(id1).baseSupply;
        uint256 bobOut = _redeem(bob, id1, p1, a1.balanceOf(bob), z1.balanceOf(bob));
        // last redeemer of market 1 gets everything that is left (minus fees accrued in this call)
        assertLe(bobOut, left1);
        assertEq(cov.getMarketState(id1).baseSupply, 0);
        assertEq(weth.balanceOf(address(cov)), _held());
        // market 2 untouched by market 1 activity
        uint256 eveOut = _redeem(eve, id2, p2, a2.balanceOf(eve), z2.balanceOf(eve));
        assertEq(cov.getMarketState(id2).baseSupply, 0);
        // only protocol fees remain and they are fully collectable
        cov.collectProtocolFee(id1, gov, type(uint128).max);
        cov.collectProtocolFee(id2, gov, type(uint128).max);
        assertEq(weth.balanceOf(address(cov)), 0);
        assertGt(eveOut, 0);
    }

    /// sound: K07 sweep - every LEX / synth mutating hook rejects an outsider.
    function test_sound_callerChecks() public {
        (ERC20 a1,) = _synths(id1);
        vm.startPrank(eve);
        vm.expectRevert(SynthToken.E_Synth_OnlyLEXCoreCanCall.selector);
        SynthToken(address(a1)).lexMint(eve, 1);
        vm.expectRevert(SynthToken.E_Synth_OnlyLEXCoreCanCall.selector);
        SynthToken(address(a1)).lexBurn(alice, 1);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.mint(MintParams({marketId: id1, marketParams: p1, baseAmountIn: 1e18, to: eve, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}), eve, 1e30);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.redeem(RedeemParams({marketId: id1, marketParams: p1, aTokenAmountIn: 1, zTokenAmountIn: 1, to: eve, minAmountOut: 0, data: "", msgValue: 0}), alice, 1e30);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.swap(_swapP(id1, p1, AssetType.BASE, AssetType.DEBT, eve, 1, "", 0), eve, 1e30);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.updateState(id1, p1, 1e30, "");
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.setMarketProtocolFee(id1, 0);
        vm.expectRevert(LSErrors.E_LEX_OnlyCovenantCanCall.selector);
        lex.initMarket(id1, p1, 0, "");
        vm.expectRevert(Errors.E_Unauthorized.selector);
        cov.setMarketPause(id1, true);
        vm.expectRevert(Errors.E_Unauthorized.selector);
        cov.setMarketPauseAddress(id1, eve);
        vm.stopPrank();
    }

    /// sound: market params are bound to the id (a user cannot route market 1's id through another curator/lex).
    function test_sound_paramsBoundToId() public {
        vm.prank(alice);
        vm.expectRevert(Errors.E_IncorrectMarketParams.selector);
        cov.mint(MintParams({marketId: id1, marketParams: p2, baseAmountIn: 1e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }

    /// sound: msg.value handling - overpay outside multicall reverts, overpay inside multicall reverts.
    function test_sound_msgValue() public {
        vm.prank(alice);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.mint{value: 1}(MintParams({marketId: id1, marketParams: p1, baseAmountIn: 1e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeCall(Covenant.mint, (MintParams({marketId: id1, marketParams: p1, baseAmountIn: 1e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0})));
        vm.prank(alice);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.multicall{value: 5}(calls);
    }
}
