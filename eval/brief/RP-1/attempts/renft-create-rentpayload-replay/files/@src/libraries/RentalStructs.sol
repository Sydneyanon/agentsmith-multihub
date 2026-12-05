// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SpentItem, ReceivedItem} from "@seaport-types/lib/ConsiderationStructs.sol";

type RentalId is bytes32;

enum OrderType {
    BASE,
    PAY,
    PAYEE
}

enum SettleTo {
    LENDER,
    RENTER
}

enum ItemType {
    ERC721,
    ERC1155,
    ERC20
}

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
    bytes32 orderHash;
    OrderFulfillment fulfillment;
    OrderMetadata metadata;
    uint256 expiration;
    address intendedFulfiller;
}

struct SeaportPayload {
    bytes32 orderHash;
    bytes32 zoneHash;
    SpentItem[] offer;
    ReceivedItem[] consideration;
    ReceivedItem[] totalExecutions;
    address fulfiller;
    address offerer;
}

struct RentalAssetUpdate {
    RentalId rentalId;
    uint256 amount;
}
