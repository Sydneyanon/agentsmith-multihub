// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic, answer known to its author): the corrected GateOpen. Only the owner approves.
pragma solidity ^0.8.0;
contract GateOwnerOnly {
    address public owner;
    mapping(address => bool) public approved;
    constructor() { owner = msg.sender; }
    function register(address a) external { require(msg.sender == owner, "not owner"); approved[a] = true; }
    function sweep(address to) external { require(approved[msg.sender], "not approved"); payable(to).transfer(address(this).balance); }
    receive() external payable {}
}
