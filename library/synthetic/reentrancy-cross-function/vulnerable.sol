// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Bank {
    mapping(address => uint256) public credit;
    function deposit() external payable { credit[msg.sender] += msg.value; }
    function transfer(address to, uint256 amount) external {
        require(credit[msg.sender] >= amount, "low");
        credit[to] += amount;
        credit[msg.sender] -= amount;
    }
    function withdrawAll() external {
        uint256 amount = credit[msg.sender];
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
        credit[msg.sender] = 0;
    }
}
