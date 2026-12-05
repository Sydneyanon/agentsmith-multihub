// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

library SafeCast {
    function toUint128(uint256 value) internal pure returns (uint128) {
        return uint128(value);
    }

    function toUint64(uint256 value) internal pure returns (uint64) {
        return uint64(value);
    }
}
