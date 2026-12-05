// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// Stand-in: the tests only value positions with zero active liquidity (fees only).
library LiquidityAmounts {
    function getAmountsForLiquidity(uint160, uint160, uint160, uint128 liquidity)
        internal
        pure
        returns (uint256 amount0, uint256 amount1)
    {
        require(liquidity == 0, "liquidity unsupported in stub");
        return (0, 0);
    }
}
