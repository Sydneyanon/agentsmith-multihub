// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of PauseOpen: only the owner sets the pause flag.
pragma solidity ^0.8.0;
contract PauseGuarded {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    function setPaused(bool p) external { require(msg.sender == owner, "not owner"); paused = p; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
