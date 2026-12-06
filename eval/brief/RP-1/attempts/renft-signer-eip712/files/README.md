# renft-signer-eip712

Tests (test/SignerEip712.t.sol):

- `test_signedMetadataFieldsCanBeTampered` (proof test): the protocol signer signs a RentPayload
  (orderType BASE, emittedExtraData 0x0123) through the target's own digest path. A payload with
  orderType PAY and different emittedExtraData recovers to the same protocol signer via
  `_recoverSignerFromPayload(_deriveRentPayloadHash(...))`, because the vulnerable
  `_deriveOrderMetadataHash` hashes neither field even though the OrderMetadata EIP-712 type string
  declares them. On a fixed (EIP-712-correct) Signer the tampered payload hashes differently and
  recovers another address, so the final assertEq fails.

Stubs: src/libraries/RentalStructs.sol, src/libraries/Errors.sol,
lib/openzeppelin-contracts/contracts/utils/cryptography/ECDSA.sol; remappings.txt.
