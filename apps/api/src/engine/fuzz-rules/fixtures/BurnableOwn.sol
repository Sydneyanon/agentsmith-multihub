// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R20): burn only your own tokens.
contract BurnableOwn {
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    constructor(uint256 initialSupply) { totalSupply = initialSupply; balanceOf[msg.sender] = initialSupply; }
    function transfer(address to, uint256 amount) external returns (bool) { balanceOf[msg.sender] -= amount; balanceOf[to] += amount; return true; }
    function burn(uint256 amount) external { balanceOf[msg.sender] -= amount; totalSupply -= amount; }
}
