// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

abstract contract Ownable {
    address private _owner;
    constructor() { _owner = msg.sender; }
    function owner() public view virtual returns (address) { return _owner; }
}
