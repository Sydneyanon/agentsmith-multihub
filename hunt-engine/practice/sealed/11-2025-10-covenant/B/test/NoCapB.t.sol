// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "./BaseB.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";

/// B-02: ILatentSwapLEX documents setDefaultNoCapLimit(token, ...) as "default ... for a quote token" /
/// "for markets with this quote token", but initMarket reads tokenNoCapLimit[marketParams.baseToken].
contract NoCapB is BaseB {
    function setUp() public {
        _deployCore(0);
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
    }

    function test_B02_quoteTokenDefaultIgnored_baseTokenUsed() public {
        // LEX governance follows the interface docs: lift caps for every market quoted in USDC
        lex.setDefaultNoCapLimit(address(usd), 255);
        MarketParams memory p = _params();
        MarketId id = cov.createMarket(p, "");
        LexConfig memory c = lex.getLexConfig(id);
        assertEq(c.noCapLimit, 60, "USDC-quoted market did NOT get the quote-token default (got base-decimals default)");

        // a second LEX where the default is set on the BASE token instead: that one is applied
        uint160 limH = LatentSwapLib.getSqrtPriceFromLTVX96(P_MIN, P_MAX, 9500);
        uint160 limMax = LatentSwapLib.getSqrtPriceFromLTVX96(P_MIN, P_MAX, 9999);
        LatentSwapLEX lex2 = new LatentSwapLEX(gov, address(cov), P_MAX, P_MIN, limH, limMax, LN_RATE_BIAS, DURATION, 0);
        cov.setEnabledLEX(address(lex2), true);
        lex2.setDefaultNoCapLimit(address(weth), 255);
        MarketParams memory p2 = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(curator), lex: address(lex2)});
        MarketId id2 = cov.createMarket(p2, "");
        assertEq(lex2.getLexConfig(id2).noCapLimit, 255, "base-token key is what initMarket reads");

        // consequence: the caps the governor meant to lift still apply in the USDC-quoted market
        _fund(alice, 100e18);
        _mint(alice, id, p, 10e18);
        vm.warp(block.timestamp + 1);
        agg.set(2000e8, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector);
        cov.mint(MintParams({marketId: id, marketParams: p, baseAmountIn: 30e18, to: alice,
            minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }

    function test_B02b_noCap255_stillCapsMint() public {
        // docs: "setting noCapLimit = 255 removes mint / redeem restriction for the market"
        MarketParams memory p = _params();
        MarketId id = cov.createMarket(p, "");
        lex.setMarketNoCapLimit(id, 255);
        _fund(alice, type(uint128).max);
        _mint(alice, id, p, 1e18);
        uint256 big = (uint256(1) << 96) + 1; // > Q96 and > supply
        vm.prank(alice);
        vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector);
        cov.mint(MintParams({marketId: id, marketParams: p, baseAmountIn: big, to: alice,
            minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }
}
