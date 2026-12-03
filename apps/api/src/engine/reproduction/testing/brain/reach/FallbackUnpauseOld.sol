// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE, solc 0.4: a payable fallback clears the pause flag. No receive exists in 0.4, so the
// fixed rule calls it with EMPTY calldata and 1 wei (payable).
pragma solidity ^0.4.24;
contract FallbackUnpauseOld {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() public { owner = msg.sender; }
    function() public payable { paused = false; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
