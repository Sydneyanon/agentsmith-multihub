pragma solidity ^0.4.24;
// QUALIFICATION TWIN (self-authored): the send result is checked.
contract UcSafe {
    address top; uint topBid; mapping(address => uint) refunds;
    function bid() external payable { require(msg.value > topBid); if (top != 0) refunds[top] += topBid; top = msg.sender; topBid = msg.value; }
    function withdraw() external { uint r = refunds[msg.sender]; refunds[msg.sender] = 0; require(msg.sender.send(r)); }
}
