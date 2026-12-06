// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R10): anyone can trigger the protocol swap, and it accepts any output (minOut = 0).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IPairMin {
    function getReserves() external view returns (uint112, uint112, uint32);
    function token0() external view returns (address);
    function swapExactIn(address tokenIn, uint256 amountIn, uint256 minOut, address to) external returns (uint256);
}
interface IFeedMin { function getPrice() external view returns (uint256); }
contract HarvesterNoSlippage {
    IERC20Min public reward;
    IERC20Min public want;
    IPairMin public pair;
    uint256 public totalWant;
    constructor(address reward_, address want_, address pair_) { reward = IERC20Min(reward_); want = IERC20Min(want_); pair = IPairMin(pair_); }
    function harvest() external {
        uint256 bal = reward.balanceOf(address(this));
        if (bal == 0) return;
        require(reward.approve(address(pair), bal));
        totalWant += pair.swapExactIn(address(reward), bal, 0, address(this));
    }
}
