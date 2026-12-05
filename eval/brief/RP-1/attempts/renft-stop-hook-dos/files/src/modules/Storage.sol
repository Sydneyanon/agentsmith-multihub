// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {RentalAssetUpdate} from "@src/libraries/RentalStructs.sol";
contract Storage {
    mapping(address => bool) public hookOnStop;
    mapping(bytes32 => bool) public orders;
    function setHookOnStop(address hook, bool enabled) external { hookOnStop[hook] = enabled; }
    function addRentals(bytes32 orderHash) external { orders[orderHash] = true; }
    function removeRentals(bytes32 orderHash, RentalAssetUpdate[] calldata) external {
        require(orders[orderHash], "rental not found");
        delete orders[orderHash];
    }
    function removeRentalsBatch(bytes32[] calldata orderHashes, RentalAssetUpdate[] calldata) external {
        for (uint256 i; i < orderHashes.length; ++i) {
            require(orders[orderHashes[i]], "rental not found");
            delete orders[orderHashes[i]];
        }
    }
}
