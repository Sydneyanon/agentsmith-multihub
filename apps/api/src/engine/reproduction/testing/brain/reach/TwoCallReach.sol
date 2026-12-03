// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic) for X-TWO-CALL@2. VULNERABLE: the fallback approves anyone, then sweep pays out. All three reach
// features at once: a linked library, constructor arguments, a fallback first call (no receive: empty calldata; 0 wei: not payable).
pragma solidity ^0.8.0;
library ApprovalLib { function requireApproved(bool a) public pure { require(a, "not approved"); } }
contract TwoCallReach {
    address public owner; uint256 public fee; mapping(address => bool) public approved;
    constructor(address o, uint256 f) { owner = o; fee = f; }
    fallback() external { approved[msg.sender] = true; }
    function sweep(address to) external { ApprovalLib.requireApproved(approved[msg.sender]); payable(to).transfer(address(this).balance); }
}
