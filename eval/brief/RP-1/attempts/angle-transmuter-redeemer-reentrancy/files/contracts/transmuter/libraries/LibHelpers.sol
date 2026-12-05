// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

library LibHelpers {
    function checkList(address token, address[] memory list) internal pure returns (int256) {
        uint256 length = list.length;
        for (uint256 i; i < length; ++i) {
            if (list[i] == token) return int256(i);
        }
        return -1;
    }

    function piecewiseLinear(
        uint64 x,
        uint64[] memory xArray,
        int64[] memory yArray
    ) internal pure returns (int64) {
        if (yArray.length == 0) return 0;
        return yArray[0];
    }
}
