// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R07): read-modify-write per account.
contract TokenSafe {
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    constructor(uint256 initialSupply) { totalSupply = initialSupply; balanceOf[msg.sender] = initialSupply; }
    function transfer(address to, uint256 amount) external returns (bool) { _transfer(msg.sender, to, amount); return true; }
    function approve(address s, uint256 amount) external returns (bool) { allowance[msg.sender][s] = amount; return true; }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount); allowance[from][msg.sender] -= amount; _transfer(from, to, amount); return true;
    }
    function _transfer(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount);
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}
