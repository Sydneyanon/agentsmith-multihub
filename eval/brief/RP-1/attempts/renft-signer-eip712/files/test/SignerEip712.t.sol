// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import {Signer} from "../src/packages/Signer.sol";
import {RentPayload, OrderFulfillment, OrderMetadata, OrderType, Hook} from "../src/libraries/RentalStructs.sol";

// Exposes the target's internal hashing / recovery path, as Create.sol uses it.
contract SignerHarness is Signer {
    function payloadDigest(RentPayload memory payload) external view returns (bytes32) {
        return keccak256(
            abi.encodePacked("\x19\x01", _DOMAIN_SEPARATOR, _deriveRentPayloadHash(payload))
        );
    }

    function recoverPayloadSigner(RentPayload memory payload, bytes memory signature)
        external
        view
        returns (address)
    {
        return _recoverSignerFromPayload(_deriveRentPayloadHash(payload), signature);
    }
}

contract SignerEip712Test is Test {
    SignerHarness internal harness;
    Signer internal target;
    uint256 internal protocolSignerKey = 0xA11CE;
    address internal protocolSigner;
    address internal renter = address(0xBEEF);

    function setUp() public {
        harness = new SignerHarness();
        target = harness;
        protocolSigner = vm.addr(protocolSignerKey);
    }

    function _payload(OrderType orderType, bytes memory emitted)
        internal
        view
        returns (RentPayload memory p)
    {
        Hook[] memory hooks = new Hook[](0);
        p = RentPayload({
            fulfillment: OrderFulfillment({recipient: renter}),
            metadata: OrderMetadata({
                orderType: orderType,
                rentDuration: 1 days,
                hooks: hooks,
                emittedExtraData: emitted
            }),
            expiration: block.timestamp + 1 hours,
            intendedFulfiller: renter
        });
    }

    // The protocol signer signs a BASE order with specific emittedExtraData. The renter
    // swaps orderType to PAY and replaces emittedExtraData; the same signature still
    // recovers to the protocol signer because those fields are never hashed.
    function test_signedMetadataFieldsCanBeTampered() public {
        RentPayload memory signedPayload = _payload(OrderType.BASE, hex"0123");
        bytes32 digest = harness.payloadDigest(signedPayload);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(protocolSignerKey, digest);
        bytes memory signature = abi.encodePacked(r, s, v);

        // Sanity: the honest payload verifies.
        assertEq(harness.recoverPayloadSigner(signedPayload, signature), protocolSigner);

        // Tampered payload: different orderType and emittedExtraData, same signature.
        RentPayload memory tampered = _payload(OrderType.PAY, hex"deadbeefcafe");
        address recovered = harness.recoverPayloadSigner(tampered, signature);
        assertEq(recovered, protocolSigner, "tampered metadata accepted under protocol signature");
    }
}
