// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Item, ItemType, OrderType, RentalId} from "@src/libraries/RentalStructs.sol";
library RentalUtils {
    function isRental(Item memory item) internal pure returns (bool) {
        return item.itemType == ItemType.ERC721 || item.itemType == ItemType.ERC1155;
    }
    function isBaseOrder(OrderType orderType) internal pure returns (bool) { return orderType == OrderType.BASE; }
    function isPayOrder(OrderType orderType) internal pure returns (bool) { return orderType == OrderType.PAY; }
    function toRentalId(Item memory item, address recipient) internal pure returns (RentalId) {
        return RentalId.wrap(keccak256(abi.encode(item.token, item.identifier, recipient)));
    }
}
