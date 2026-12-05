// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

/// @dev Minimal ReentrancyGuard stub.
abstract contract ReentrancyGuard {
    uint256 private _status;

    constructor() {
        _status = 1;
    }

    modifier nonReentrant() {
        _status = 2;
        _;
        _status = 1;
    }
}
