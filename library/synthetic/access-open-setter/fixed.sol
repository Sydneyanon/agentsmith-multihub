// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Treasury {
    address public owner;
    constructor() { owner = msg.sender; }
    function setOwner(address next) external { require(msg.sender == owner, "owner"); owner = next; }
    function sweep(address payable to) external { require(msg.sender == owner, "owner"); to.transfer(address(this).balance); }
    receive() external payable {}
}
