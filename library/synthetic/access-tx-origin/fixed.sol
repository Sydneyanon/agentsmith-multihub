// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Wallet {
    address public owner;
    constructor() { owner = msg.sender; }
    function pay(address payable to, uint256 amount) external { require(msg.sender == owner, "owner"); to.transfer(amount); }
    receive() external payable {}
}
