// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// Minimal stand-in: only tick 0 is exercised by the tests (price 1).
library TickMath {
    int24 internal constant MIN_TICK = -887272;
    int24 internal constant MAX_TICK = 887272;
    uint160 internal constant MIN_SQRT_RATIO = 4295128739;
    uint160 internal constant MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342;

    function getSqrtRatioAtTick(int24 tick) internal pure returns (uint160 sqrtPriceX96) {
        require(tick == 0, "tick unsupported in stub");
        sqrtPriceX96 = uint160(2 ** 96);
    }

    function getTickAtSqrtRatio(uint160 sqrtPriceX96) internal pure returns (int24 tick) {
        require(sqrtPriceX96 == uint160(2 ** 96), "price unsupported in stub");
        tick = 0;
    }
}
