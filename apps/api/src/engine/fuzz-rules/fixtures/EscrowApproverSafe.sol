// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R17): clears the approval after the escrow call and refunds what was not taken.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IEscrowMin { function take(uint256 amount) external returns (uint256); }
contract EscrowApproverSafe {
    IERC20Min public token;
    uint256 public held;
    constructor(address token_) { token = IERC20Min(token_); }
    function fund(address escrow, uint256 amount) external {
        require(token.transferFrom(msg.sender, address(this), amount));
        require(token.approve(escrow, amount));
        IEscrowMin(escrow).take(amount);
        require(token.approve(escrow, 0));
        uint256 left = token.balanceOf(address(this)) - held;
        if (left > 0) require(token.transfer(msg.sender, left));
    }
}
