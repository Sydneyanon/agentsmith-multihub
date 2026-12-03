// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). SAFE TWIN of TwoCallReach: only the owner (the constructor's fresh address) approves via the fallback.
pragma solidity ^0.8.0;
library ApprovalLib { function requireApproved(bool a) public pure { require(a, "not approved"); } }
contract TwoCallReachGuarded {
    address public owner; uint256 public fee; mapping(address => bool) public approved;
    constructor(address o, uint256 f) { owner = o; fee = f; }
    fallback() external { require(msg.sender == owner, "not owner"); approved[msg.sender] = true; }
    function sweep(address to) external { ApprovalLib.requireApproved(approved[msg.sender]); payable(to).transfer(address(this).balance); }
}
