// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of FallbackUnpauseOld: only the owner can clear the pause flag through the fallback.
pragma solidity ^0.4.24;
contract FallbackUnpauseOldGuarded {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() public { owner = msg.sender; }
    function() public payable { require(msg.sender == owner, "not owner"); paused = false; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
