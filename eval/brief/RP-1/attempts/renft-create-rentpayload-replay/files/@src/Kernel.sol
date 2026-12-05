// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Keycode, Role, toRole, fromKeycode, fromRole} from "@src/libraries/KernelUtils.sol";
import {ZoneParameters} from "@seaport-core/lib/rental/ConsiderationStructs.sol";
import {ZoneInterface} from "@src/interfaces/IZone.sol";

struct Permissions {
    Keycode keycode;
    bytes4 funcSelector;
}

abstract contract Policy {
    Kernel public kernel;

    constructor(Kernel kernel_) {
        kernel = kernel_;
    }

    modifier onlyKernel() {
        require(msg.sender == address(kernel), "only kernel");
        _;
    }

    modifier onlyRole(bytes32 role_) {
        require(kernel.hasRole(msg.sender, toRole(role_)), "missing role");
        _;
    }

    function configureDependencies() external virtual returns (Keycode[] memory dependencies) {}

    function requestPermissions() external view virtual returns (Permissions[] memory requests) {}

    function getModuleAddress(Keycode keycode_) internal view returns (address) {
        return kernel.getModuleForKeycode(keycode_);
    }
}

/// Minimal kernel: modules by keycode, roles by address.
contract Kernel {
    address public admin;
    mapping(bytes5 => address) public modules;
    mapping(address => mapping(bytes32 => bool)) public roles;

    constructor() {
        admin = msg.sender;
    }

    function installModule(Keycode keycode_, address module_) external {
        require(msg.sender == admin, "only admin");
        modules[fromKeycode(keycode_)] = module_;
    }

    function activatePolicy(Policy policy_) external {
        require(msg.sender == admin, "only admin");
        policy_.configureDependencies();
    }

    function grantRole(Role role_, address addr_) external {
        require(msg.sender == admin, "only admin");
        roles[addr_][fromRole(role_)] = true;
    }

    function getModuleForKeycode(Keycode keycode_) external view returns (address) {
        return modules[fromKeycode(keycode_)];
    }

    function hasRole(address addr_, Role role_) external view returns (bool) {
        return roles[addr_][fromRole(role_)];
    }
}

/// Stand-in for Seaport: forwards fulfilled orders to the zone.
/// `fulfill` forwards immediately. `queue` stores an order and the next plain
/// ETH ping to this contract forwards it, so a fulfillment the zone rejects
/// fails only that ping and leaves earlier fulfillments in place.
contract SeaportRelay {
    ZoneInterface public pendingZone;
    bytes public pendingParams;

    function fulfill(ZoneInterface zone, ZoneParameters calldata params) external {
        zone.validateOrder(params);
    }

    function queue(ZoneInterface zone, ZoneParameters calldata params) external {
        pendingZone = zone;
        pendingParams = abi.encode(params);
    }

    receive() external payable {
        ZoneParameters memory params = abi.decode(pendingParams, (ZoneParameters));
        delete pendingParams;
        pendingZone.validateOrder(params);
    }
}
