// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.0;

interface IV3Oracle {
    function getValue(uint256 tokenId, address token)
        external
        view
        returns (uint256 value, uint256 feeValue, uint256 price0X96, uint256 price1X96);

    function getPositionBreakdown(uint256 tokenId)
        external
        view
        returns (
            address token0,
            address token1,
            uint24 fee,
            uint128 liquidity,
            uint256 amount0,
            uint256 amount1,
            uint128 fees0,
            uint128 fees1
        );
}
