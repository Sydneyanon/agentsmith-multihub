// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

/// Stand-in for the Uniswap v3 position manager handle.
/// The real interface returns a 12-value tuple from positions(); decoding that tuple with the legacy
/// pipeline (no via-ir) overflows the stack. Here the handle is an address-backed type whose
/// positions() fetches the same data as one memory struct and hands it back as the same 12 values.
type INonfungiblePositionManager is address;

struct NPMPosition {
    uint96 nonce;
    address operator;
    address token0;
    address token1;
    uint24 fee;
    int24 tickLower;
    int24 tickUpper;
    uint128 liquidity;
    uint256 feeGrowthInside0LastX128;
    uint256 feeGrowthInside1LastX128;
    uint128 tokensOwed0;
    uint128 tokensOwed1;
}

interface INPMRaw {
    function factory() external view returns (address);
    function ownerOf(uint256 tokenId) external view returns (address);
    function positions(uint256 tokenId) external view returns (NPMPosition memory);
}

function factory(INonfungiblePositionManager npm) view returns (address) {
    return INPMRaw(INonfungiblePositionManager.unwrap(npm)).factory();
}

function ownerOf(INonfungiblePositionManager npm, uint256 tokenId) view returns (address) {
    return INPMRaw(INonfungiblePositionManager.unwrap(npm)).ownerOf(tokenId);
}

function positions(INonfungiblePositionManager npm, uint256 tokenId)
    view
    returns (
        uint96 nonce,
        address operator,
        address token0,
        address token1,
        uint24 fee,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity,
        uint256 feeGrowthInside0LastX128,
        uint256 feeGrowthInside1LastX128,
        uint128 tokensOwed0,
        uint128 tokensOwed1
    )
{
    NPMPosition memory p = INPMRaw(INonfungiblePositionManager.unwrap(npm)).positions(tokenId);
    nonce = p.nonce;
    operator = p.operator;
    token0 = p.token0;
    token1 = p.token1;
    fee = p.fee;
    tickLower = p.tickLower;
    tickUpper = p.tickUpper;
    liquidity = p.liquidity;
    feeGrowthInside0LastX128 = p.feeGrowthInside0LastX128;
    feeGrowthInside1LastX128 = p.feeGrowthInside1LastX128;
    tokensOwed0 = p.tokensOwed0;
    tokensOwed1 = p.tokensOwed1;
}

using {factory, ownerOf, positions} for INonfungiblePositionManager global;
