// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Minimal stand-in for OpenZeppelin's ERC1967Upgrade, providing only the
// members that UUPSUpgradeable relies on. The implementation pointer is kept
// in a plain storage variable so no assembly is needed.
abstract contract ERC1967Upgrade {
    bytes32 internal constant _IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    address private _impl;

    event Upgraded(address indexed implementation);

    function _getImplementation() internal view returns (address) {
        return _impl;
    }

    // Reads back the stored implementation pointer. Not part of the target;
    // the fix does not touch this file.
    function getImpl() public view returns (address) {
        return _impl;
    }

    function _upgradeToAndCallSecure(
        address newImplementation,
        bytes memory data,
        bool forceCall
    ) internal {
        data;
        forceCall;
        _impl = newImplementation;
        emit Upgraded(newImplementation);
    }
}
