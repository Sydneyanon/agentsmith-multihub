pragma solidity ^0.4.24;
// QUALIFICATION FIXTURE (self-authored): anyone can take ownership, and ownership pays out.
contract AcVuln {
    address public owner;
    constructor() public { owner = msg.sender; }
    function Stake() public payable { owner = msg.sender; }
    function withdraw() public { require(msg.sender == owner); msg.sender.transfer(address(this).balance); }
}
