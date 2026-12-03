// SPDX-License-Identifier: UNLICENSED
// SELF-AUTHORED FIXTURE (synthetic). FALSE LEAD BY DESIGN: anyone may open the sale once its start time has passed.
pragma solidity ^0.8.0;
contract StartByDesign {
    uint256 public startTime; bool public started; mapping(address => uint256) public bought;
    constructor() { startTime = block.timestamp; }
    function start() external { require(block.timestamp >= startTime, "too early"); started = true; }
    function buy() external payable { require(started, "not started"); bought[msg.sender] += msg.value; }
}
