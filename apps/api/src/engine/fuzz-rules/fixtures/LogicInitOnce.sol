// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R19): sets the flag.
contract LogicInitOnce {
    bool public initialized;
    address public owner;
    uint256 public cap;
    function initialize(address owner_, uint256 cap_) external {
        require(!initialized, "already initialized");
        initialized = true;
        owner = owner_; cap = cap_;
    }
    function setCap(uint256 c) external { require(msg.sender == owner, "owner"); cap = c; }
}
