// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

import {Keycode} from "../Kernel.sol";

function toKeycode(bytes5 keycode_) pure returns (Keycode) {
    return Keycode.wrap(keycode_);
}

function fromKeycode(Keycode keycode_) pure returns (bytes5) {
    return Keycode.unwrap(keycode_);
}
