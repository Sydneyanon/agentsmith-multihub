// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import "../proxy/utils/Initializable.sol";
abstract contract OwnableUpgradeable is Initializable {
    address private _owner;
    modifier onlyOwner() { require(msg.sender == _owner, "not owner"); _; }
    function owner() public view returns (address) { return _owner; }
    function _transferOwnership(address o) internal { _owner = o; }
}
