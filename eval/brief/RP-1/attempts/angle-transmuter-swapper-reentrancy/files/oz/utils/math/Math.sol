// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

library Math {
    enum Rounding { Down, Up, Zero, Ceil, Floor }

    function mulDiv(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256) {
        return (a * b) / denominator;
    }

    function mulDiv(uint256 a, uint256 b, uint256 denominator, Rounding rounding) internal pure returns (uint256) {
        uint256 result = (a * b) / denominator;
        if (rounding == Rounding.Up && (a * b) % denominator != 0) {
            result += 1;
        }
        return result;
    }

    function sqrt(uint256 a) internal pure returns (uint256) {
        if (a == 0) return 0;
        uint256 x = a;
        uint256 y = (x + 1) / 2;
        while (y < x) {
            x = y;
            y = (x + a / x) / 2;
        }
        return x;
    }

    function sqrt(uint256 a, Rounding) internal pure returns (uint256) {
        return sqrt(a);
    }

    function max(uint256 a, uint256 b) internal pure returns (uint256) {
        return a >= b ? a : b;
    }

    function min(uint256 a, uint256 b) internal pure returns (uint256) {
        return a < b ? a : b;
    }
}
