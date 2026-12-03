// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE, solc 0.4 (0.4 link placeholder form), NESTED libraries: PauseCheck links Flag.
pragma solidity ^0.4.24;
library Flag { function isSet(bool p) public pure returns (bool) { return p; } }
library PauseCheck { function requireOpen(bool p) public { require(!Flag.isSet(p), "paused"); } }
contract LibLinkedPauseOld {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() public { owner = msg.sender; }
    function setPaused(bool p) external { paused = p; }
    function claim() external { PauseCheck.requireOpen(paused); claimed[msg.sender] = true; }
}
