// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
type Keycode is bytes5;
struct Permissions { Keycode keycode; bytes4 funcSelector; }

contract Kernel {
    mapping(bytes5 => address) public modules;
    function installModule(bytes5 keycode, address module) external { modules[keycode] = module; }
    function getModuleForKeycode(Keycode keycode) external view returns (address) { return modules[Keycode.unwrap(keycode)]; }
    function activatePolicy(Policy policy) external {
        policy.configureDependencies();
        policy.requestPermissions();
    }
}

abstract contract Policy {
    Kernel public kernel;
    constructor(Kernel kernel_) { kernel = kernel_; }
    modifier onlyKernel() {
        require(msg.sender == address(kernel), "only kernel");
        _;
    }
    function getModuleAddress(Keycode keycode_) internal view returns (address) { return kernel.getModuleForKeycode(keycode_); }
    function configureDependencies() external virtual returns (Keycode[] memory dependencies) {}
    function requestPermissions() external view virtual returns (Permissions[] memory requests) {}
}
