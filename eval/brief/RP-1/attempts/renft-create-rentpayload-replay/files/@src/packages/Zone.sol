// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ZoneParameters} from "@seaport-core/lib/rental/ConsiderationStructs.sol";
import {ZoneInterface} from "@src/interfaces/IZone.sol";

abstract contract Zone is ZoneInterface {
    function validateOrder(ZoneParameters calldata zoneParams) external virtual override returns (bytes4);
}
