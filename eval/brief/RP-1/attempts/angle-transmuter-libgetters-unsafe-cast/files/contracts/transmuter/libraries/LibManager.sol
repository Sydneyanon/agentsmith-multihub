// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
library LibManager {
    function totalAssets(bytes memory) internal pure returns (uint256[] memory balances, uint256 totalValue) {
        balances = new uint256[](0);
        totalValue = 0;
    }
}
