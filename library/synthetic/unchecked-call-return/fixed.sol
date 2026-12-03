// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Payout {
    mapping(address => uint256) public owed;
    function credit(address who) external payable { owed[who] += msg.value; }
    function claim() external {
        uint256 amount = owed[msg.sender];
        owed[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "send failed");
    }
}
