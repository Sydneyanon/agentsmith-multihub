// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of LibLinkedPauseOld: only the owner sets the pause flag.
pragma solidity ^0.4.24;
library Flag { function isSet(bool p) public pure returns (bool) { return p; } }
library PauseCheck { function requireOpen(bool p) public { require(!Flag.isSet(p), "paused"); } }
contract LibLinkedPauseOldGuarded {
    address public owner; bool public paused; mapping(address => bool) public claimed;
    constructor() public { owner = msg.sender; }
    function setPaused(bool p) external { require(msg.sender == owner, "not owner"); paused = p; }
    function claim() external { PauseCheck.requireOpen(paused); claimed[msg.sender] = true; }
}
