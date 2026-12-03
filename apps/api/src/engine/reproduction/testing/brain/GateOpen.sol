// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic, answer known to its author): anyone can approve themselves, then sweep.
pragma solidity ^0.8.0;
contract GateOpen {
    address public owner;
    mapping(address => bool) public approved;
    constructor() { owner = msg.sender; }
    function register() external { approved[msg.sender] = true; }
    function sweep(address to) external { require(approved[msg.sender], "not approved"); payable(to).transfer(address(this).balance); }
    receive() external payable {}
}
