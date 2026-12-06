// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

library LibOracle {
    function readMint(bytes memory) internal pure returns (uint256) {
        return 1e18;
    }

    function getBurnOracle(address, bytes memory) internal pure returns (uint256 ratio, uint256 oracleValue) {
        return (1e18, 1e18);
    }
}
