// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R12): the same balance-delta credit, behind a reentrancy lock.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract TokenDeltaVaultLocked {
    mapping(address => mapping(address => uint256)) public balances; // user => token => amount
    uint256 private locked = 1;
    modifier lock() { require(locked == 1, "locked"); locked = 2; _; locked = 1; }
    function deposit(address token, uint256 amount) external lock {
        uint256 before = IERC20Min(token).balanceOf(address(this));
        require(IERC20Min(token).transferFrom(msg.sender, address(this), amount));
        balances[msg.sender][token] += IERC20Min(token).balanceOf(address(this)) - before;
    }
    function withdraw(address token, uint256 amount) external lock {
        balances[msg.sender][token] -= amount;
        require(IERC20Min(token).transfer(msg.sender, amount));
    }
}
