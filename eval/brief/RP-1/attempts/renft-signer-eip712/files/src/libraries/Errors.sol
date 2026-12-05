// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

library Errors {
    error SignerPackage_UnauthorizedFulfiller(address actualFulfiller, address intendedFulfiller);
    error SignerPackage_SignatureExpired(uint256 currentTimestamp, uint256 expiration);
}
