// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RentalId, RentalAssetUpdate} from "@src/libraries/RentalStructs.sol";

/// Simplified accumulator: appends abi-encoded (rentalId, amount) pairs.
abstract contract Accumulator {
    function _insert(bytes memory rentalAssets, RentalId rentalId, uint256 rentalAssetAmount) internal pure {
        // Simplified: the real version grows the array in place in memory.
        rentalAssets;
        rentalId;
        rentalAssetAmount;
    }

    function _convertToStatic(bytes memory rentalAssetUpdates) internal pure returns (RentalAssetUpdate[] memory updates) {
        rentalAssetUpdates;
        updates = new RentalAssetUpdate[](0);
    }
}
