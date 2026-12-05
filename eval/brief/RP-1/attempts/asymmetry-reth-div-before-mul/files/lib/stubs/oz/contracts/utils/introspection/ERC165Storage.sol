// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
abstract contract ERC165Storage {
    mapping(bytes4 => bool) private _supportedInterfaces;
    function supportsInterface(bytes4 id) public view virtual returns (bool) { return _supportedInterfaces[id]; }
    function _registerInterface(bytes4 id) internal virtual { _supportedInterfaces[id] = true; }
}
