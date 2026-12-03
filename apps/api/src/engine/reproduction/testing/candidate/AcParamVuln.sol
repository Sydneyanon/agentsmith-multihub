pragma solidity ^0.4.24;
// CANDIDATE QUALIFICATION FIXTURE (self-authored): anyone can name a new owner, and ownership pays out.
contract AcParamVuln {
    address public owner;
    constructor() public { owner = msg.sender; }
    function setOwner(address next) public { owner = next; }
    function withdraw() public { require(msg.sender == owner); msg.sender.transfer(address(this).balance); }
}
