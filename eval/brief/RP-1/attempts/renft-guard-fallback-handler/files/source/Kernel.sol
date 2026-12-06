// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

// Keycode is a 5-byte identifier for a module.
type Keycode is bytes5;

// A keycode <> function selector pair that represents a permission.
struct Permissions {
    Keycode keycode;
    bytes4 funcSelector;
}

/**
 * @notice Minimal re-implementation of the Default framework kernel, sufficient
 *         to compile and drive the Guard policy.
 */
contract Kernel {
    // Module registry: keycode -> module address.
    mapping(bytes5 => address) internal modules;

    function setModuleAddress(Keycode keycode_, address module_) external {
        modules[Keycode.unwrap(keycode_)] = module_;
    }

    function getModuleAddress(Keycode keycode_) external view returns (address) {
        return modules[Keycode.unwrap(keycode_)];
    }
}

/**
 * @notice Minimal Policy base contract.
 */
abstract contract Policy {
    Kernel public kernel;

    constructor(Kernel kernel_) {
        kernel = kernel_;
    }

    modifier onlyKernel() {
        if (msg.sender != address(kernel)) {
            revert("Policy: caller is not the kernel");
        }
        _;
    }

    // Role gating is not relevant to the finding; left permissive for the harness.
    modifier onlyRole(string memory) {
        _;
    }

    function getModuleAddress(Keycode keycode_) internal view returns (address) {
        return kernel.getModuleAddress(keycode_);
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
