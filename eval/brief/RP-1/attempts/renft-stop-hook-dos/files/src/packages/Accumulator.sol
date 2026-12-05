// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {RentalId, RentalAssetUpdate} from "@src/libraries/RentalStructs.sol";
// Simplified accumulator: the order hash alone drives storage removal in this stub.
abstract contract Accumulator {
    function _insert(bytes memory, RentalId, uint256) internal pure {}
    function _convertToStatic(bytes memory) internal pure returns (RentalAssetUpdate[] memory updates) {
        updates = new RentalAssetUpdate[](0);
    }
}
