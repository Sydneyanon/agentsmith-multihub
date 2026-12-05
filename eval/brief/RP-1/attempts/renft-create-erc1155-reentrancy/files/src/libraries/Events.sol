// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Item, Hook, OrderType} from "@src/libraries/RentalStructs.sol";

library Events {
    event RentalOrderStarted(
        bytes32 orderHash,
        bytes extraData,
        bytes32 seaportOrderHash,
        Item[] items,
        Hook[] hooks,
        OrderType orderType,
        address lender,
        address renter,
        address rentalWallet,
        uint256 startTimestamp,
        uint256 endTimestamp
    );
}
