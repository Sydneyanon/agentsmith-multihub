// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of FallbackUnpause: only the owner can clear the pause flag through the fallback.
pragma solidity ^0.8.0;
contract FallbackUnpauseGuarded {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    fallback() external { require(msg.sender == owner, "not owner"); paused = false; }
    receive() external payable {}
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
