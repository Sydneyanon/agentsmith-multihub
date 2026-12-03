// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE: anyone can pause; the writer takes bytes and string, the guarded function a string.
// The functions REVERT unless they receive the policy's values (bytes empty, string "x"), so a wrong encoding shows.
pragma solidity ^0.8.0;
contract BytesArgPause {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    function setPaused(bytes calldata why, string calldata by) external { require(why.length == 0 && keccak256(bytes(by)) == keccak256("x"), "args"); paused = true; }
    function claim(string calldata memo) external { require(bytes(memo).length == 1, "args"); require(!paused, "paused"); claimed[msg.sender] = true; }
}
