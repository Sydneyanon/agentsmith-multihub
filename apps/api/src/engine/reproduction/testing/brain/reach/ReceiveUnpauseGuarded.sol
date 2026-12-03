// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of ReceiveUnpause: only the owner can clear the pause flag by sending ether.
pragma solidity ^0.8.0;
contract ReceiveUnpauseGuarded {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    receive() external payable { require(msg.sender == owner, "not owner"); paused = false; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
