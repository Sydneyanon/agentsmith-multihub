// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RentalAssetUpdate, RentalId} from "@src/libraries/RentalStructs.sol";

// Minimal stub of the reNFT Accumulator package. The real implementation packs
// updates into a bytes buffer via assembly; this stub keeps them in a transient
// array, which is behaviourally equivalent for a single rental order.
abstract contract Accumulator {
    RentalAssetUpdate[] private _pending;

    function _insert(
        bytes memory,
        RentalId rentalId,
        uint256 amount
    ) internal {
        _pending.push(RentalAssetUpdate({rentalId: rentalId, amount: amount}));
    }

    function _convertToStatic(
        bytes memory
    ) internal returns (RentalAssetUpdate[] memory updates) {
        updates = new RentalAssetUpdate[](_pending.length);
        for (uint256 i = 0; i < _pending.length; ++i) {
            updates[i] = _pending[i];
        }
        delete _pending;
    }
}
