// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic; answer known to its author). VULNERABLE: anyone can set the pause flag.
pragma solidity ^0.8.0;
contract PauseOpen {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    function setPaused(bool p) external { paused = p; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
