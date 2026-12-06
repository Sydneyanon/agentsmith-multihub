// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {RentalOrder, Item, ItemType} from "@src/libraries/RentalStructs.sol";
interface IERC721Like { function transferFrom(address from, address to, uint256 id) external; }
abstract contract Reclaimer {
    // Called by the rental safe (stub executes it as a plain call on behalf of the safe).
    function reclaimRentalOrder(RentalOrder calldata rentalOrder) external {}
}
