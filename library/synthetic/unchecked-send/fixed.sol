// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Refunds {
    mapping(address => uint256) public refund;
    function add(address who) external payable { refund[who] += msg.value; }
    function take() external {
        uint256 amount = refund[msg.sender];
        refund[msg.sender] = 0;
        require(payable(msg.sender).send(amount), "send failed");
    }
}
