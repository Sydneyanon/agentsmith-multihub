// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
contract Vault {
  mapping(address => uint) public bal; address public owner;
  constructor(address o) {  owner = o; }
  function deposit() external payable { bal[msg.sender] += msg.value; }
  function withdraw() external { require(msg.sender == owner, "not owner"); uint x = bal[msg.sender] * 2; bal[msg.sender] = 0; payable(msg.sender).transfer(x); }
  receive() external payable {}
}
