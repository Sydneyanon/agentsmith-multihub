// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). VULNERABLE, two steps: anyone can clear the initialised flag, then initialise again.
pragma solidity ^0.8.0;
contract InitAgain {
    address public admin; bool public initialized;
    constructor() { initialize(msg.sender); }
    function initialize(address a) public { require(!initialized, "already"); admin = a; initialized = true; }
    function reset() external { initialized = false; }
}
