// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

library SafeCast {
    function toUint128(uint256 v) internal pure returns (uint128) {
        require(v <= type(uint128).max, "SafeCast: 128");
        return uint128(v);
    }

    function toUint192(uint256 v) internal pure returns (uint192) {
        require(v <= type(uint192).max, "SafeCast: 192");
        return uint192(v);
    }
}
