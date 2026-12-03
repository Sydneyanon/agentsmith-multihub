// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of CtorArgsPause: only the owner (the constructor's address argument) sets the pause
// flag. Under the policy the owner is a fresh address, never an actor, so the writer must revert for A.
pragma solidity ^0.8.0;
contract CtorArgsPauseGuarded {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor(address o, uint256 cap, int8 d, string memory label, bytes32 tag, bool on, uint256[] memory xs, bytes memory data) {
        require(o != address(0) && cap == 1 && d == 1 && keccak256(bytes(label)) == keccak256("x") && tag == bytes32(hex"0101010101010101010101010101010101010101010101010101010101010101")
            && on && xs.length == 0 && data.length == 0, "ctor");
        owner = o;
    }
    function setPaused(bool p) external { require(msg.sender == owner, "not owner"); paused = p; }
    function claim() external { require(!paused, "paused"); claimed[msg.sender] = true; }
}
