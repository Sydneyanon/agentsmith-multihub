// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import "../Storage.sol";

library LibStorage {
    function transmuterStorage() internal pure returns (TransmuterStorage storage ts) {
        // Uninitialized storage pointer resolves to slot 0.
    }
}
