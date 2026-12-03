pragma solidity ^0.4.24;
// CANDIDATE QUALIFICATION TWIN (self-authored): only the owner can name a new owner.
contract AcParamSafe {
    address public owner;
    constructor() public { owner = msg.sender; }
    function setOwner(address next) public { require(msg.sender == owner); owner = next; }
    function withdraw() public { require(msg.sender == owner); msg.sender.transfer(address(this).balance); }
}
