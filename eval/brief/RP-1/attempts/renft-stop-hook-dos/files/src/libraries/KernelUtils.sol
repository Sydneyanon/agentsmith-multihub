// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Keycode} from "@src/Kernel.sol";
function toKeycode(bytes5 keycode_) pure returns (Keycode) { return Keycode.wrap(keycode_); }
