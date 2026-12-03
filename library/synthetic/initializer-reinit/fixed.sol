// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Pool {
    address public admin;
    bool public initialized;
    function initialize(address a) external { require(!initialized, "done"); admin = a; initialized = true; }
    function drain(address payable to) external { require(msg.sender == admin, "admin"); to.transfer(address(this).balance); }
    receive() external payable {}
}
