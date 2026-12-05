// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
library LibOracle {
    /// Stub: redemption price of 1 (BASE_18) for every collateral
    function readRedemption(bytes memory) internal pure returns (uint256) {
        return 1e18;
    }
}
