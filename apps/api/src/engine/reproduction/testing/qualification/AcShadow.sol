pragma solidity ^0.4.24;
// QUALIFICATION FIXTURE (self-authored): a shadowed owner; Stake changes the getter but not the authority.
contract Base { address public owner; constructor() public { owner = msg.sender; } modifier onlyOwner() { require(msg.sender == owner); _; } }
contract AcShadow is Base {
    address public owner;
    function Stake() public payable { owner = msg.sender; }
    function withdraw() public onlyOwner { msg.sender.transfer(address(this).balance); }
}
