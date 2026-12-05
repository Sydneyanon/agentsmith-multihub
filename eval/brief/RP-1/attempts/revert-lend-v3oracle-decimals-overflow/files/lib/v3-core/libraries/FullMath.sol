// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// 512-bit mulDiv (Remco Bloemen), written without inline assembly.
library FullMath {
    function mulDiv(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256 result) {
        unchecked {
            uint256 prod0 = a * b;
            uint256 mm = mulmod(a, b, type(uint256).max);
            uint256 prod1 = mm - prod0 - (mm < prod0 ? 1 : 0);
            if (prod1 == 0) {
                require(denominator > 0, "denominator zero");
                return prod0 / denominator;
            }
            require(denominator > prod1, "mulDiv overflow");
            uint256 remainder = mulmod(a, b, denominator);
            prod1 = prod1 - (remainder > prod0 ? 1 : 0);
            prod0 = prod0 - remainder;
            uint256 twos = denominator & (~denominator + 1);
            denominator = denominator / twos;
            prod0 = prod0 / twos;
            twos = ((0 - twos) / twos) + 1;
            prod0 |= prod1 * twos;
            uint256 inv = (3 * denominator) ^ 2;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            result = prod0 * inv;
        }
    }

    function mulDivRoundingUp(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256 result) {
        result = mulDiv(a, b, denominator);
        if (mulmod(a, b, denominator) > 0) {
            require(result < type(uint256).max, "round overflow");
            result++;
        }
    }
}
