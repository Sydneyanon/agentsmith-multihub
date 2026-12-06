// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

library LibHelpers {
    function convertDecimalTo(uint256 amount, uint256 fromDecimals, uint256 toDecimals) internal pure returns (uint256) {
        if (fromDecimals > toDecimals) {
            return amount / 10 ** (fromDecimals - toDecimals);
        } else if (fromDecimals < toDecimals) {
            return amount * 10 ** (toDecimals - fromDecimals);
        }
        return amount;
    }

    function findLowerBound(bool, uint64[] memory, uint64, uint64) internal pure returns (uint256) {
        return 0;
    }
}
