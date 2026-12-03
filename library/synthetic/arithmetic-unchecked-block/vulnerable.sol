// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Points {
    mapping(address => uint256) public points;
    function spend(uint256 amount) external {
        unchecked { points[msg.sender] -= amount; }
    }
    function grant(address who, uint256 amount) external { require(amount <= 100, "cap"); points[who] += amount; }
}
