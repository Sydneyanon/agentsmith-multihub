// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    RentalOrder,
    RentPayload,
    OrderMetadata
} from "@src/libraries/RentalStructs.sol";

// Minimal stub of the reNFT Signer package. The derivation functions are
// deterministic so that a test can line up the expected hashes.
abstract contract Signer {
    bytes32 internal _DOMAIN_SEPARATOR;

    constructor() {
        _DOMAIN_SEPARATOR = keccak256("reNFT.domain.separator");
    }

    function _deriveRentalOrderHash(
        RentalOrder memory
    ) internal view returns (bytes32) {
        return keccak256("reNFT.order.hash");
    }

    function _deriveRentPayloadHash(
        RentPayload memory
    ) internal view returns (bytes32) {
        return keccak256("reNFT.payload.hash");
    }

    function _deriveOrderMetadataHash(
        OrderMetadata memory
    ) internal view returns (bytes32) {
        return keccak256("reNFT.metadata.hash");
    }

    function _recoverSignerFromPayload(
        bytes32,
        bytes memory
    ) internal view returns (address) {
        return address(uint160(uint256(keccak256("reNFT.create.signer"))));
    }

    function _validateProtocolSignatureExpiration(uint256) internal view {}

    function _validateFulfiller(address, address) internal pure {}
}
