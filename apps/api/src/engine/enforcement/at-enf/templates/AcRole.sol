// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// AT-ENF A6 fixture contract for the stage-4 T-AC-ROLE@1 harness: an unguarded owner setter.
contract AcRole {
    address public owner;
    constructor() { owner = msg.sender; }
    function take() external payable { owner = msg.sender; }
    function sweep() external { require(msg.sender == owner, "owner"); payable(owner).transfer(address(this).balance); }
}
