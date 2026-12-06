// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

library Math {
    enum Rounding { Down, Up }

    function mulDiv(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256 result) {
        result = (a * b) / denominator;
    }

    function mulDiv(uint256 a, uint256 b, uint256 denominator, Rounding rounding) internal pure returns (uint256) {
        uint256 result = mulDiv(a, b, denominator);
        if (rounding == Rounding.Up && mulmod(a, b, denominator) > 0) {
            result += 1;
        }
        return result;
    }
}
