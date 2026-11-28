pragma solidity ^0.4.24;
// QUALIFICATION TWIN (self-authored): only the owner can call Stake.
contract AcSafe {
    address public owner;
    constructor() public { owner = msg.sender; }
    function Stake() public payable { require(msg.sender == owner); owner = msg.sender; }
    function withdraw() public { require(msg.sender == owner); msg.sender.transfer(address(this).balance); }
}
