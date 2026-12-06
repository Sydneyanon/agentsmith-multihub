// SPDX-License-Identifier: MIT
pragma solidity 0.6.12;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R18): setOracle has no access check (solc 0.6.12 on purpose: older-compiler harness check).
contract TreasuryOpen {
    address public owner;
    address public oracle;
    uint256 public fee;
    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }
    constructor(address oracle_) public { owner = msg.sender; oracle = oracle_; }
    function setOracle(address o) external { oracle = o; }
    function setFee(uint256 f) external onlyOwner { fee = f; }
    function poke() external {}
}
