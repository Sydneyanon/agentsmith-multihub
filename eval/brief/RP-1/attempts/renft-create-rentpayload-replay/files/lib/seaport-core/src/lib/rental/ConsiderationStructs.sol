// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SpentItem, ReceivedItem} from "@seaport-types/lib/ConsiderationStructs.sol";

struct ZoneParameters {
    bytes32 orderHash;
    address fulfiller;
    address offerer;
    SpentItem[] offer;
    ReceivedItem[] consideration;
    ReceivedItem[] totalExecutions;
    bytes extraData;
    bytes32[] orderHashes;
    uint256 startTime;
    uint256 endTime;
    bytes32 zoneHash;
}
