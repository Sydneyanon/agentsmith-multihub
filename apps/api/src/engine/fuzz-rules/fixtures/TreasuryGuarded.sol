// SPDX-License-Identifier: MIT
pragma solidity 0.6.12;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R18): setOracle is owner-only (solc 0.6.12).
contract TreasuryGuarded {
    address public owner;
    address public oracle;
    uint256 public fee;
    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }
    constructor(address oracle_) public { owner = msg.sender; oracle = oracle_; }
    function setOracle(address o) external onlyOwner { oracle = o; }
    function setFee(uint256 f) external onlyOwner { fee = f; }
    function poke() external {}
}
