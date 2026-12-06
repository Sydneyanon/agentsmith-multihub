// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SpentItem, ReceivedItem} from "@seaport-types/lib/ConsiderationStructs.sol";
import {OrderType as SeaportOrderType} from "@seaport-core/lib/rental/ConsiderationStructs.sol";

enum ItemType {
    ERC721,
    ERC1155,
    ERC20
}

enum SettleTo {
    LENDER,
    RENTER
}

enum OrderType {
    BASE,
    PAY,
    PAYEE
}

type RentalId is bytes32;

struct Item {
    ItemType itemType;
    SettleTo settleTo;
    address token;
    uint256 amount;
    uint256 identifier;
}

struct Hook {
    address target;
    uint256 itemIndex;
    bytes extraData;
}

struct OrderFulfillment {
    address recipient;
}

struct OrderMetadata {
    OrderType orderType;
    uint256 rentDuration;
    Hook[] hooks;
    bytes emittedExtraData;
}

struct RentPayload {
    OrderFulfillment fulfillment;
    OrderMetadata metadata;
    uint256 expiration;
    address intendedFulfiller;
    bytes32 orderHash;
}

struct SeaportPayload {
    bytes32 orderHash;
    bytes32 zoneHash;
    SpentItem[] offer;
    ReceivedItem[] consideration;
    ReceivedItem[] totalExecutions;
    address fulfiller;
    address offerer;
    SeaportOrderType orderType;
}

struct RentalOrder {
    bytes32 seaportOrderHash;
    Item[] items;
    Hook[] hooks;
    OrderType orderType;
    address lender;
    address renter;
    address rentalWallet;
    uint256 startTimestamp;
    uint256 endTimestamp;
}

struct RentalAssetUpdate {
    RentalId rentalId;
    uint256 amount;
}
