// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ItemType} from "@seaport-types/lib/ConsiderationStructs.sol";
import {OrderType as SeaportOrderType} from "@seaport-core/lib/rental/ConsiderationStructs.sol";

library Errors {
    error CreatePolicy_OfferCountZero();
    error CreatePolicy_SeaportItemTypeNotSupported(ItemType itemType);
    error CreatePolicy_ItemCountZero(uint256 totalRentals, uint256 totalPayments);
    error CreatePolicy_ConsiderationCountZero();
    error CreatePolicy_ConsiderationCountNonZero(uint256 count);
    error CreatePolicy_OfferCountNonZero(uint256 count);
    error CreatePolicy_SeaportOrderTypeNotSupported(SeaportOrderType orderType);
    error CreatePolicy_InvalidPayloadForOrderHash(bytes32 payloadHash, bytes32 seaportHash);
    error CreatePolicy_RentDurationTooLong(uint256 rentDuration);
    error CreatePolicy_RentDurationZero();
    error CreatePolicy_InvalidOrderMetadataHash();
    error CreatePolicy_InvalidRentalSafe(address safe);
    error CreatePolicy_InvalidSafeOwner(address owner, address safe);
    error CreatePolicy_UnexpectedTokenRecipient(
        ItemType itemType,
        address token,
        uint256 identifier,
        uint256 amount,
        address actualRecipient,
        address expectedRecipient
    );
    error CreatePolicy_AssetNotWhitelisted(address asset);
    error CreatePolicy_PaymentNotWhitelisted(address payment);
    error CreatePolicy_UnauthorizedCreatePolicySigner(address signer);

    error Shared_OrderTypeNotSupported(uint8 orderType);
    error Shared_NonRentalHookItem(uint256 itemIndex);
    error Shared_HookFailString(string reason);
    error Shared_HookFailBytes(bytes reason);
}
