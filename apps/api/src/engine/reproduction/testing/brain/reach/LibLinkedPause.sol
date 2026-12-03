// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic; answer known to its author). VULNERABLE: anyone can set the pause flag; the check is in a LINKED
// library (a public library function, so the creation bytecode holds a link placeholder).
pragma solidity ^0.8.0;
library PauseLib { function requireOpen(bool p) public pure { require(!p, "paused"); } }
contract LibLinkedPause {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    function setPaused(bool p) external { paused = p; }
    function claim() external { PauseLib.requireOpen(paused); claimed[msg.sender] = true; }
}
