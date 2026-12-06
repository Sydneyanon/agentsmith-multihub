// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SpentItem, ReceivedItem} from "@seaport-types/lib/ConsiderationStructs.sol";

// Minimal stub of the reNFT rental fork of Seaport's zone parameters.
enum OrderType {
    FULL_OPEN,
    PARTIAL_OPEN,
    FULL_RESTRICTED,
    PARTIAL_RESTRICTED,
    CONTRACT
}

struct ZoneParameters {
    bytes32 orderHash;
    address fulfiller;
    address offerer;
    SpentItem[] offer;
    ReceivedItem[] consideration;
    ReceivedItem[] totalExecutions;
    bytes extraData;
    bytes32 zoneHash;
    OrderType orderType;
}
