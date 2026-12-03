// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). ABSTENTION CASE: PauseOpen with a constructor argument the experiment has no policy for.
pragma solidity ^0.8.0;
contract PauseCtorArgs {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor(address o) { owner = o; }
    function setPaused(bool p) external { paused = p; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
