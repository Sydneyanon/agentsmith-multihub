// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

library SafeCast {
    function toUint128(uint256 value) internal pure returns (uint128) {
        require(value <= type(uint128).max);
        return uint128(value);
    }
    function toUint216(uint256 value) internal pure returns (uint216) {
        require(value <= type(uint216).max);
        return uint216(value);
    }
}
