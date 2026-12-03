// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). MISSING INFORMATION: the condition asks another contract, which the model does not resolve.
pragma solidity ^0.8.0;
interface IGate { function isOpen() external view returns (bool); }
contract OracleGate {
    address public gate; uint256 public count;
    constructor() { gate = address(this); }
    function setGate(address g) external { gate = g; }
    function act() external { require(IGate(gate).isOpen(), "closed"); count += 1; }
    function isOpen() external pure returns (bool) { return false; }
}
