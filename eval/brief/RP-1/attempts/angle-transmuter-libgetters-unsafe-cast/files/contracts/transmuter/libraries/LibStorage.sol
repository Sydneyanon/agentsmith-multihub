// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
import "../Storage.sol";
library LibStorage {
    bytes32 internal constant TRANSMUTER_STORAGE_POSITION = keccak256("transmuter.storage.stub");
    function transmuterStorage() internal pure returns (TransmuterStorage storage ts) {
        bytes32 position = TRANSMUTER_STORAGE_POSITION;
        assembly {
            ts.slot := position
        }
    }
}
