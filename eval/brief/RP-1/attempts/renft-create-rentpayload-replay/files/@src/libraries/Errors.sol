// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ItemType as SeaportItemType} from "@seaport-types/lib/ConsiderationStructs.sol";

library Errors {
    error Shared_OrderTypeNotSupported(uint8 orderType);
    error Shared_NonRentalHookItem(uint256 itemIndex);
    error Shared_HookFailString(string revertReason);
    error Shared_HookFailBytes(bytes revertData);

    error SignerPackage_SignatureExpired(uint256 currentTimestamp, uint256 expiredAt);
    error SignerPackage_UnauthorizedFulfiller(address actualFulfiller, address intendedFulfiller);

    error CreatePolicy_OfferCountZero();
    error CreatePolicy_ConsiderationCountZero();
    error CreatePolicy_ItemCountZero(uint256 totalRentals, uint256 totalPayments);
    error CreatePolicy_ConsiderationCountNonZero(uint256 totalConsiderations);
    error CreatePolicy_OfferCountNonZero(uint256 totalOffers);
    error CreatePolicy_SeaportItemTypeNotSupported(SeaportItemType itemType);
    error CreatePolicy_RentDurationTooLong(uint256 rentDuration);
    error CreatePolicy_RentDurationZero();
    error CreatePolicy_InvalidOrderMetadataHash();
    error CreatePolicy_InvalidRentalSafe(address safe);
    error CreatePolicy_InvalidSafeOwner(address owner, address safe);
    error CreatePolicy_UnexpectedTokenRecipient(
        SeaportItemType itemType,
        address token,
        uint256 identifier,
        uint256 amount,
        address currentOwner,
        address expectedOwner
    );
    error CreatePolicy_AssetNotWhitelisted(address token);
    error CreatePolicy_PaymentNotWhitelisted(address token);
    error CreatePolicy_UnauthorizedCreatePolicySigner();

    // Order-hash binding / replay errors.
    error CreatePolicy_InvalidPayloadOrderHash();
    error CreatePolicy_InvalidOrderHash();
    error CreatePolicy_OrderHashMismatch();
    error CreatePolicy_PayloadOrderHashMismatch();
    error CreatePolicy_UnexpectedOrderHash();
    error CreatePolicy_SignatureReused();
    error CreatePolicy_PayloadAlreadyUsed();
    error CreatePolicy_RentPayloadReplayed();
}
