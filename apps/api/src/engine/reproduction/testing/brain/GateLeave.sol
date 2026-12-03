// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic, answer known to its author): the open function can only REMOVE the caller's approval.
pragma solidity ^0.8.0;
contract GateLeave {
    address public owner;
    mapping(address => bool) public approved;
    constructor() { owner = msg.sender; }
    function approve(address a) external { require(msg.sender == owner, "not owner"); approved[a] = true; }
    function leave() external { approved[msg.sender] = false; }
    function sweep(address to) external { require(approved[msg.sender], "not approved"); payable(to).transfer(address(this).balance); }
    receive() external payable {}
}
