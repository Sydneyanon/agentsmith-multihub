// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of BytesArgPause: only the owner pauses.
pragma solidity ^0.8.0;
contract BytesArgPauseGuarded {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    function setPaused(bytes calldata why, string calldata by) external { require(msg.sender == owner, "not owner"); require(why.length == 0 && keccak256(bytes(by)) == keccak256("x"), "args"); paused = true; }
    function claim(string calldata memo) external { require(bytes(memo).length == 1, "args"); require(!paused, "paused"); claimed[msg.sender] = true; }
}
