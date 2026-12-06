// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Keycode, Role} from "@src/Kernel.sol";

function toKeycode(bytes5 keycode_) pure returns (Keycode) {
    return Keycode.wrap(keycode_);
}

function toRole(bytes32 role_) pure returns (Role) {
    return Role.wrap(role_);
}
