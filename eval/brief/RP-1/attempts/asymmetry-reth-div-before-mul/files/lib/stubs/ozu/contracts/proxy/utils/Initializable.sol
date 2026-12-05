// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
abstract contract Initializable {
    uint8 private _initialized;
    modifier initializer() { require(_initialized == 0, "already initialized"); _initialized = 1; _; }
    function _disableInitializers() internal virtual { _initialized = type(uint8).max; }
}
