// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R06): the amount pulled is narrowed to uint64, the amount credited is not (unsafe downcast).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract LedgerCast {
    IERC20Min public token;
    mapping(address => uint256) public balances;
    constructor(address token_) { token = IERC20Min(token_); }
    function deposit(uint256 amount) external {
        require(token.transferFrom(msg.sender, address(this), uint64(amount)));
        balances[msg.sender] += amount;
    }
    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount);
        balances[msg.sender] -= amount;
        require(token.transfer(msg.sender, amount));
    }
}
