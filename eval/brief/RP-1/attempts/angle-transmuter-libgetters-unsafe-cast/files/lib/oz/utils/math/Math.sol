// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
library Math {
    enum Rounding { Down, Up, Zero }
    function mulDiv(uint256 x, uint256 y, uint256 d, Rounding r) internal pure returns (uint256 res) {
        res = (x * y) / d;
        if (r == Rounding.Up && (x * y) % d > 0) res += 1;
    }
}
