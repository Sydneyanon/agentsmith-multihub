// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R17): approves a caller-chosen escrow and never clears what it did not take.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IEscrowMin { function take(uint256 amount) external returns (uint256); }
contract EscrowApprover {
    IERC20Min public token;
    uint256 public held;
    constructor(address token_) { token = IERC20Min(token_); }
    function fund(address escrow, uint256 amount) external {
        require(token.transferFrom(msg.sender, address(this), amount));
        require(token.approve(escrow, amount));
        IEscrowMin(escrow).take(amount);

    }
}
