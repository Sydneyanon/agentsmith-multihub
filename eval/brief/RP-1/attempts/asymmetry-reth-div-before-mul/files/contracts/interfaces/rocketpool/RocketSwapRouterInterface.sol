// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;
interface RocketSwapRouterInterface {
    function swapTo(uint256 a, uint256 b, uint256 minOut, uint256 idealOut) external payable;
    function swapFrom(uint256 a, uint256 b, uint256 minOut, uint256 idealOut, uint256 amt) external;
}
