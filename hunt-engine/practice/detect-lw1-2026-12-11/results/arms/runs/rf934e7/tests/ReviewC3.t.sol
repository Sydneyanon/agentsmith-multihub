// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./ReviewCBase.sol";
import {OverlayV1UniswapV3Market} from "../../contracts/OverlayV1UniswapV3Market.sol";
import {TickMath} from "../../contracts/libraries/UniswapV3OracleLibrary/TickMath.sol";

contract ReviewC_Depth is ReviewCBase {

    function setUp() public { _setUp(); }

    /// C-09: ethIs0 is read from the OVL/ETH feed but used to pick the ETH reserve of the market feed.
    /// When ETH sits on different sides in the two pools, depth (and so the OI cap bound) is computed
    /// from the non-ETH reserve.
    function test_C09_depthUsesWrongPoolOrdering() public {
        address USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7; // > WETH, so WETH is token0
        int24 t = 69078;                                           // about 1000 USDT per WETH
        MockPoolC mkt = new MockPoolC(WETH, USDT, t, 1e18);
        MockPoolC ovlF = new MockPoolC(address(tok), WETH, 0, 1e18); // ETH is token1 here
        OverlayV1UniswapV3Market m = new OverlayV1UniswapV3Market(
            address(ms), address(ovlF), address(mkt), USDT, WETH, 1e18, 3600, 600, 5e18);
        m.setEverything(343454218783234, 0.00573e18, 600, 1e18, type(uint128).max, 26320e18, 2592000, 86400);
        _next(60);

        uint d = m.depth();
        uint sqrtP = TickMath.getSqrtRatioAtTick(t);
        uint ethReserve = (uint(1e18) << 96) / sqrtP;           // WETH is token0: x = L / sqrtP
        uint otherReserve = (uint(1e18) * sqrtP) >> 96;         // USDT side: y = L * sqrtP
        uint correctDepth = ethReserve / 2;                     // ovlPrice 1, lmbda 1
        assertTrue(d > correctDepth * 900, "depth not inflated");
        assertTrue(d > otherReserve / 2 * 99 / 100 && d < otherReserve / 2 * 101 / 100, "depth not from other reserve");
    }
}
