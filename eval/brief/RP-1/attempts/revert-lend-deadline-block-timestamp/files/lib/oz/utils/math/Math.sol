// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

library Math {
    enum Rounding {
        Down,
        Up,
        Zero
    }

    function mulDiv(uint256 x, uint256 y, uint256 d) internal pure returns (uint256) {
        return x * y / d;
    }

    function mulDiv(uint256 x, uint256 y, uint256 d, Rounding r) internal pure returns (uint256 result) {
        result = x * y / d;
        if (r == Rounding.Up && (x * y) % d > 0) {
            result += 1;
        }
    }
}
