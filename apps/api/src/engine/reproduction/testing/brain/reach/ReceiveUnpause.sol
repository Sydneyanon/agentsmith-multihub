// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE: the RECEIVE function clears the pause flag for anyone sending ether (rule: 1 wei).
pragma solidity ^0.8.0;
contract ReceiveUnpause {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    receive() external payable { paused = false; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
