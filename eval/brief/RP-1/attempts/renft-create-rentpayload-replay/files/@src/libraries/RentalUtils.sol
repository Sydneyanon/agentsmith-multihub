// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SpentItem, ReceivedItem, ItemType as SeaportItemType} from "@seaport-types/lib/ConsiderationStructs.sol";
import {Item, ItemType, OrderType, RentalId} from "@src/libraries/RentalStructs.sol";

library RentalUtils {
    function toRentalId(Item memory item, address recipient) internal pure returns (RentalId) {
        return RentalId.wrap(keccak256(abi.encodePacked(recipient, item.token, item.identifier)));
    }

    function isERC721(Item memory item) internal pure returns (bool) {
        return item.itemType == ItemType.ERC721;
    }

    function isERC1155(Item memory item) internal pure returns (bool) {
        return item.itemType == ItemType.ERC1155;
    }

    function isERC20(Item memory item) internal pure returns (bool) {
        return item.itemType == ItemType.ERC20;
    }

    function isRental(Item memory item) internal pure returns (bool) {
        return isERC721(item) || isERC1155(item);
    }

    function isERC721(SpentItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC721;
    }

    function isERC1155(SpentItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC1155;
    }

    function isERC20(SpentItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC20;
    }

    function isRental(SpentItem memory item) internal pure returns (bool) {
        return isERC721(item) || isERC1155(item);
    }

    function isERC721(ReceivedItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC721;
    }

    function isERC1155(ReceivedItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC1155;
    }

    function isERC20(ReceivedItem memory item) internal pure returns (bool) {
        return item.itemType == SeaportItemType.ERC20;
    }

    function isRental(ReceivedItem memory item) internal pure returns (bool) {
        return isERC721(item) || isERC1155(item);
    }

    function isBaseOrder(OrderType orderType) internal pure returns (bool) {
        return orderType == OrderType.BASE;
    }

    function isPayOrder(OrderType orderType) internal pure returns (bool) {
        return orderType == OrderType.PAY;
    }

    function isPayeeOrder(OrderType orderType) internal pure returns (bool) {
        return orderType == OrderType.PAYEE;
    }
}
