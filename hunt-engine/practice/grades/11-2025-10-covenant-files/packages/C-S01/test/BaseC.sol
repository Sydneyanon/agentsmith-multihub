// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {Covenant} from "src/Covenant.sol";
import {CovenantCurator} from "src/curators/CovenantCurator.sol";
import {ChainlinkOracle} from "src/curators/oracles/chainlink/ChainlinkOracle.sol";
import {LatentSwapLEX} from "src/lex/latentswap/LatentSwapLEX.sol";
import {LatentSwapLib} from "src/periphery/libraries/LatentSwapLib.sol";
import {FixedPoint} from "src/lex/latentswap/libraries/FixedPoint.sol";
import {MarketId, MarketParams, MintParams, RedeemParams, SwapParams, AssetType, SynthTokens, MarketState} from "src/interfaces/ICovenant.sol";
import {ILatentSwapLEX, LexState, LexConfig} from "src/lex/latentswap/interfaces/ILatentSwapLEX.sol";

contract TokC is ERC20 {
    uint8 internal d;
    constructor(string memory n, uint8 d_) ERC20(n, n) { d = d_; }
    function decimals() public view override returns (uint8) { return d; }
    function mint(address to, uint256 v) external { _mint(to, v); }
}

/// MOCK: Chainlink aggregator only (oracle feed). Curator + ChainlinkOracle adapter are the real in-scope contracts.
contract MockFeedC {
    int256 public answer; uint256 public updatedAt; uint8 public decimals = 8;
    function set(int256 a) external { answer = a; updatedAt = block.timestamp; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) { return (1, answer, updatedAt, updatedAt, 1); }
}

abstract contract BaseC is Test {
    Covenant public cov; CovenantCurator cur; ChainlinkOracle orc; LatentSwapLEX public lex; MockFeedC public feed;
    TokC base; TokC quote;
    MarketParams mp; MarketId mid; IERC20 public aTok; IERC20 public zTok;
    address public gov = address(0xA11CE);
    address public alice = address(0xA1); address public bob = address(0xB0B); address public eve = address(0xE5E);

    uint8 _swapFee; uint32 _tLTV; uint256 _width; uint32 _dur;
    function _deploy(uint8 swapFee, uint32 targetLTV, uint256 width, uint32 duration, uint8 baseDec, uint8 quoteDec, int256 px) internal {
        _swapFee = swapFee; _tLTV = targetLTV; _width = width; _dur = duration;
        vm.warp(1_700_000_000);
        base = new TokC("WETH", baseDec); quote = new TokC("USDC", quoteDec);
        feed = new MockFeedC(); feed.set(px);
        _deployCore();
        _users();
    }
    function _deployCore() internal {
        cov = new Covenant(gov);
        cur = new CovenantCurator(gov);
        orc = new ChainlinkOracle(address(base), address(quote), address(feed), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(base), address(quote), address(orc));
        (uint160 A, uint160 B) = LatentSwapLib.getMarketEdgePrices(_tLTV, _width);
        uint160 limHigh = uint160(FixedPoint.Q96 + (uint256(B) - FixedPoint.Q96) / 2);
        uint160 limMax = uint160(FixedPoint.Q96 + ((uint256(B) - FixedPoint.Q96) * 3) / 4);
        lex = new LatentSwapLEX(gov, address(cov), B, A, limHigh, limMax, 0, _dur, _swapFee);
        vm.startPrank(gov); cov.setEnabledLEX(address(lex), true); cov.setEnabledCurator(address(cur), true); vm.stopPrank();
        mp = MarketParams({baseToken: address(base), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        mid = cov.createMarket(mp, "");
        SynthTokens memory st = lex.getSynthTokens(mid);
        aTok = IERC20(st.aToken); zTok = IERC20(st.zToken);
    }
    function _users() internal {
        address[3] memory us = [alice, bob, eve];
        for (uint256 i; i < 3; i++) {
            base.mint(us[i], 1e40);
            vm.prank(us[i]); base.approve(address(cov), type(uint256).max);
        }
    }

    function _mint(address who, uint256 amt) internal returns (uint256 a, uint256 z) {
        vm.prank(who);
        (a, z) = cov.mint(MintParams({marketId: mid, marketParams: mp, baseAmountIn: amt, to: who, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }
    function _redeem(address who, uint256 a, uint256 z) internal returns (uint256 out) {
        vm.prank(who);
        out = cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0}));
    }
    function _swap(address who, AssetType i, AssetType o, uint256 amt, bool exactIn) internal returns (uint256 r) {
        vm.prank(who);
        r = cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: i, assetOut: o, to: who, amountSpecified: amt, amountLimit: exactIn ? 0 : type(uint256).max, isExactIn: exactIn, data: "", msgValue: 0}));
    }
    function _tick(uint256 dt) internal { vm.warp(block.timestamp + dt); feed.set(feed.answer()); }
    function _price(int256 p) internal { feed.set(p); }
    function _baseSupply() internal view returns (uint256) { return cov.getMarketState(mid).baseSupply; }
    function _update() internal { cov.updateState(mid, mp, "", 0); }
    function _etwap() internal view returns (uint256) { return lex.getLexState(mid).lastETWAPBaseSupply; }
    function _tryRedeem(address who, uint256 a, uint256 z) internal returns (bool ok, bytes4 sel, uint256 out) {
        vm.prank(who);
        try cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0})) returns (uint256 o) {
            ok = true; out = o;
        } catch (bytes memory err) {
            if (err.length >= 4) sel = bytes4(err);
        }
    }
}
