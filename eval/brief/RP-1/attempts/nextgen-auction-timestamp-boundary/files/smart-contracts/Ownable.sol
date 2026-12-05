// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract Ownable {
    address private _owner;

    constructor() {
        _owner = msg.sender;
    }

    function owner() public view returns (address) {
        return _owner;
    }
}
