// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R23): balances are scaled by 10000 but the K check scales the reserves by 1000**2 (fork constant mismatch).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract PairSwapos {
    address public token0;
    address public token1;
    uint112 private reserve0;
    uint112 private reserve1;
    constructor(address token0_, address token1_) { token0 = token0_; token1 = token1_; }
    function getReserves() external view returns (uint112, uint112, uint32) { return (reserve0, reserve1, 0); }
    function sync() public { reserve0 = uint112(IERC20Min(token0).balanceOf(address(this))); reserve1 = uint112(IERC20Min(token1).balanceOf(address(this))); }
    function swap(uint256 amount0Out, uint256 amount1Out, address to, bytes calldata) external {
        require(amount0Out > 0 || amount1Out > 0, "no output");
        (uint256 r0, uint256 r1) = (reserve0, reserve1);
        require(amount0Out < r0 && amount1Out < r1, "liquidity");
        if (amount0Out > 0) require(IERC20Min(token0).transfer(to, amount0Out));
        if (amount1Out > 0) require(IERC20Min(token1).transfer(to, amount1Out));
        uint256 b0 = IERC20Min(token0).balanceOf(address(this));
        uint256 b1 = IERC20Min(token1).balanceOf(address(this));
        uint256 in0 = b0 > r0 - amount0Out ? b0 - (r0 - amount0Out) : 0;
        uint256 in1 = b1 > r1 - amount1Out ? b1 - (r1 - amount1Out) : 0;
        require(in0 > 0 || in1 > 0, "no input");
        uint256 adj0 = b0 * 10000 - in0 * 10;
        uint256 adj1 = b1 * 10000 - in1 * 10;
        require(adj0 * adj1 >= r0 * r1 * 1000**2, "K");
        sync();
    }
}
