// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

interface ISwapper {
    function swapExactInput(uint256 amountIn, uint256 amountOutMin, address tokenIn, address tokenOut, address to, uint256 deadline) external returns (uint256 amountOut);
    function swapExactInputWithPermit(uint256 amountIn, uint256 amountOutMin, address tokenIn, address to, uint256 deadline, bytes memory permitData) external returns (uint256 amountOut);
    function swapExactOutput(uint256 amountOut, uint256 amountInMax, address tokenIn, address tokenOut, address to, uint256 deadline) external returns (uint256 amountIn);
    function swapExactOutputWithPermit(uint256 amountOut, uint256 amountInMax, address tokenIn, address to, uint256 deadline, bytes memory permitData) external returns (uint256 amountIn);
    function quoteIn(uint256 amountIn, address tokenIn, address tokenOut) external view returns (uint256 amountOut);
    function quoteOut(uint256 amountOut, address tokenIn, address tokenOut) external view returns (uint256 amountIn);
}
