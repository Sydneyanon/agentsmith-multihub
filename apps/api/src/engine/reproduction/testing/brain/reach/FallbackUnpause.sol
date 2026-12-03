// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE: the FALLBACK clears the pause flag for anyone. It also has a receive function, so the
// fixed rule reaches the fallback with the non-matching calldata 0xffffffff (and 0 wei: the fallback is not payable).
pragma solidity ^0.8.0;
contract FallbackUnpause {
    address public owner; bool public paused = true; mapping(address => bool) public claimed;
    constructor() { owner = msg.sender; }
    fallback() external { paused = false; }
    receive() external payable {}
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
