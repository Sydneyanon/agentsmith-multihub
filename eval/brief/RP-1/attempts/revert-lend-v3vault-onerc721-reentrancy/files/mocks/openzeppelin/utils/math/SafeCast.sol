// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

library SafeCast {
    function toUint192(uint256 value) internal pure returns (uint192) {
        require(value <= type(uint192).max, "SafeCast: overflow uint192");
        return uint192(value);
    }

    function toUint128(uint256 value) internal pure returns (uint128) {
        require(value <= type(uint128).max, "SafeCast: overflow uint128");
        return uint128(value);
    }
}
