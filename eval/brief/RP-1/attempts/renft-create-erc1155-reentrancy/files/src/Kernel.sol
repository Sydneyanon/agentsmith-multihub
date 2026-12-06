// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

type Keycode is bytes5;
type Role is bytes32;

struct Permissions {
    Keycode keycode;
    bytes4 funcSelector;
}

// Minimal stub of the reNFT Default kernel.
contract Kernel {
    mapping(bytes5 => address) internal _modules;

    function installModule(Keycode keycode_, address module_) external {
        _modules[Keycode.unwrap(keycode_)] = module_;
    }

    function getModuleForKeycode(Keycode keycode_) external view returns (address) {
        return _modules[Keycode.unwrap(keycode_)];
    }

    function hasRole(address, Role) external pure returns (bool) {
        return true;
    }
}

// Minimal stub of the reNFT Policy base.
abstract contract Policy {
    Kernel public kernel;

    constructor(Kernel kernel_) {
        kernel = kernel_;
    }

    modifier onlyKernel() {
        _;
    }

    modifier onlyRole(bytes32 role_) {
        _;
    }

    function getModuleAddress(Keycode keycode_) internal view returns (address) {
        return kernel.getModuleForKeycode(keycode_);
    }

    function configureDependencies()
        external
        virtual
        returns (Keycode[] memory dependencies);

    function requestPermissions()
        external
        view
        virtual
        returns (Permissions[] memory requests);
}
