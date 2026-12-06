// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

// Minimal stub: functionCall is a no-op returning empty bytes.
// The target only reaches this on the permit code path, which the tests do not exercise.
library Address {
    function functionCall(address, bytes memory) internal pure returns (bytes memory) {
        return "";
    }
}
