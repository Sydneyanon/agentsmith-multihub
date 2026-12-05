// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import { TransmuterStorage } from "../Storage.sol";

library LibStorage {
    bytes32 internal constant TRANSMUTER_STORAGE_POSITION = keccak256("diamond.standard.transmuter.storage");

    function transmuterStorage() internal pure returns (TransmuterStorage storage ts) {
        bytes32 position = TRANSMUTER_STORAGE_POSITION;
        assembly {
            ts.slot := position
        }
    }
}
