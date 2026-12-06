// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RentalOrder, RentPayload, OrderMetadata, Hook, Item} from "@src/libraries/RentalStructs.sol";
import {Errors} from "@src/libraries/Errors.sol";

abstract contract Signer {
    bytes32 internal immutable _DOMAIN_SEPARATOR;

    constructor() {
        _DOMAIN_SEPARATOR = keccak256(abi.encode(keccak256("ReNFT-Rental"), block.chainid, address(this)));
    }

    function _recoverSignerFromPayload(bytes32 payloadHash, bytes memory signature)
        internal
        view
        returns (address)
    {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", _DOMAIN_SEPARATOR, payloadHash));
        (uint8 v, bytes32 r, bytes32 s) = abi.decode(signature, (uint8, bytes32, bytes32));
        return ecrecover(digest, v, r, s);
    }

    function _deriveItemHash(Item memory item) internal pure returns (bytes32) {
        return keccak256(abi.encode(item.itemType, item.settleTo, item.token, item.amount, item.identifier));
    }

    function _deriveHookHash(Hook memory hook) internal pure returns (bytes32) {
        return keccak256(abi.encode(hook.target, hook.itemIndex, keccak256(hook.extraData)));
    }

    function _deriveHooksHash(Hook[] memory hooks) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](hooks.length);
        for (uint256 i; i < hooks.length; ++i) {
            hashes[i] = _deriveHookHash(hooks[i]);
        }
        return keccak256(abi.encodePacked(hashes));
    }

    function _deriveRentalOrderHash(RentalOrder memory order) internal pure returns (bytes32) {
        bytes32[] memory itemHashes = new bytes32[](order.items.length);
        for (uint256 i; i < order.items.length; ++i) {
            itemHashes[i] = _deriveItemHash(order.items[i]);
        }
        return keccak256(
            abi.encode(
                order.seaportOrderHash,
                keccak256(abi.encodePacked(itemHashes)),
                _deriveHooksHash(order.hooks),
                order.orderType,
                order.lender,
                order.renter,
                order.rentalWallet,
                order.startTimestamp,
                order.endTimestamp
            )
        );
    }

    function _deriveOrderMetadataHash(OrderMetadata memory metadata) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                metadata.orderType,
                metadata.rentDuration,
                _deriveHooksHash(metadata.hooks),
                keccak256(metadata.emittedExtraData)
            )
        );
    }

    function _deriveRentPayloadHash(RentPayload memory payload) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                payload.orderHash,
                payload.fulfillment.recipient,
                _deriveOrderMetadataHash(payload.metadata),
                payload.expiration,
                payload.intendedFulfiller
            )
        );
    }

    function _validateProtocolSignatureExpiration(uint256 expiration) internal view {
        if (block.timestamp > expiration) {
            revert Errors.SignerPackage_SignatureExpired(block.timestamp, expiration);
        }
    }

    function _validateFulfiller(address intendedFulfiller, address actualFulfiller) internal pure {
        if (intendedFulfiller != actualFulfiller) {
            revert Errors.SignerPackage_UnauthorizedFulfiller(actualFulfiller, intendedFulfiller);
        }
    }
}
