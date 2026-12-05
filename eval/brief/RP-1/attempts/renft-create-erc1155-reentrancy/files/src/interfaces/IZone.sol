// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ZoneParameters} from "@seaport-core/lib/rental/ConsiderationStructs.sol";

interface ZoneInterface {
    function validateOrder(
        ZoneParameters calldata zoneParams
    ) external returns (bytes4 validOrderMagicValue);
}
