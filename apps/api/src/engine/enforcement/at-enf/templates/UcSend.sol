// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// AT-ENF R7 fixture contract for the stage-4 T-UC-SEND@1 harness: an unchecked native send.
contract UcSend {
    mapping(address => uint256) public credit;
    function pay() external payable { credit[msg.sender] += msg.value; }
    function claim() external { uint256 a = credit[msg.sender]; credit[msg.sender] = 0; bool ok = payable(msg.sender).send(a); ok; }
}
