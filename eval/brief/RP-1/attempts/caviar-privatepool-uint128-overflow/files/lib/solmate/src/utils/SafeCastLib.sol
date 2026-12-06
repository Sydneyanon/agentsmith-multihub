// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

/// Minimal SafeCastLib stub.
library SafeCastLib {
    function safeCastTo248(uint256 x) internal pure returns (uint248 y) { require(x < 1 << 248, "OVERFLOW"); y = uint248(x); }
    function safeCastTo224(uint256 x) internal pure returns (uint224 y) { require(x < 1 << 224, "OVERFLOW"); y = uint224(x); }
    function safeCastTo192(uint256 x) internal pure returns (uint192 y) { require(x < 1 << 192, "OVERFLOW"); y = uint192(x); }
    function safeCastTo160(uint256 x) internal pure returns (uint160 y) { require(x < 1 << 160, "OVERFLOW"); y = uint160(x); }
    function safeCastTo128(uint256 x) internal pure returns (uint128 y) { require(x < 1 << 128, "OVERFLOW"); y = uint128(x); }
    function safeCastTo96(uint256 x) internal pure returns (uint96 y) { require(x < 1 << 96, "OVERFLOW"); y = uint96(x); }
    function safeCastTo64(uint256 x) internal pure returns (uint64 y) { require(x < 1 << 64, "OVERFLOW"); y = uint64(x); }
    function safeCastTo32(uint256 x) internal pure returns (uint32 y) { require(x < 1 << 32, "OVERFLOW"); y = uint32(x); }
    function safeCastTo24(uint256 x) internal pure returns (uint24 y) { require(x < 1 << 24, "OVERFLOW"); y = uint24(x); }
    function safeCastTo16(uint256 x) internal pure returns (uint16 y) { require(x < 1 << 16, "OVERFLOW"); y = uint16(x); }
    function safeCastTo8(uint256 x) internal pure returns (uint8 y) { require(x < 1 << 8, "OVERFLOW"); y = uint8(x); }
}
