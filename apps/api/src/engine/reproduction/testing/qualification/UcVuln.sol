pragma solidity ^0.4.24;
// QUALIFICATION FIXTURE (self-authored): a refund whose send result is ignored after the credit is cleared.
contract UcVuln {
    address top; uint topBid; mapping(address => uint) refunds;
    function bid() external payable { require(msg.value > topBid); if (top != 0) refunds[top] += topBid; top = msg.sender; topBid = msg.value; }
    function withdraw() external { uint r = refunds[msg.sender]; refunds[msg.sender] = 0; msg.sender.send(r); }
}
