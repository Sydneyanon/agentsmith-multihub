// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R15): pays out only what actually arrived from the pool (balance delta).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IPoolMin { function swap(address tokenIn, uint256 amountIn) external returns (uint256 amountOut); }
contract SwapRouterMeasured {
    IERC20Min public tokenIn;
    IERC20Min public tokenOut;
    constructor(address tokenIn_, address tokenOut_) { tokenIn = IERC20Min(tokenIn_); tokenOut = IERC20Min(tokenOut_); }
    function exchange(address pool, uint256 amountIn) external {
        require(tokenIn.transferFrom(msg.sender, pool, amountIn));
        uint256 before = tokenOut.balanceOf(address(this));
        IPoolMin(pool).swap(address(tokenIn), amountIn);
        uint256 out = tokenOut.balanceOf(address(this)) - before;
        require(tokenOut.transfer(msg.sender, out));
    }
}
