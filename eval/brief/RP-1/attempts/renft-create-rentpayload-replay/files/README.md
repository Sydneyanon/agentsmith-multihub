# renft-create-rentpayload-replay

Tests (test/RentPayloadReplay.t.sol):

- `test_SignedPayloadStartsOneRental`: control. The protocol signer signs one RentPayload for Seaport order A;
  fulfilling order A through Create.validateOrder starts exactly one rental (Storage.totalRentals == 1) and
  credits one 100-token payment to the escrow.
- `test_ReplayRentPayloadOnSecondOrder` (proof): the same signed RentPayload and signature, issued for order A,
  are replayed as extraData on a different Seaport order B. On the vulnerable Create, validateOrder accepts the
  replay and starts a second rental: Storage.totalRentals == 2 and escrow deposits == 200. With the payload bound
  to its order (or replay prevented), the order B fulfillment is rejected, the counts stay at 1 / 100 and the
  assertion fails.

Stubs: `@src/` holds minimal Kernel/Policy, Storage, PaymentEscrow, Signer (EIP-712-style digest, signature as
abi.encode(v, r, s)), Zone, Accumulator, RentalStructs (RentPayload carries an `orderHash` field), RentalUtils,
Errors, Events and interfaces; `lib/` holds the Seaport struct and Solady LibString stubs. `SeaportRelay` (in
`@src/Kernel.sol`) stands in for Seaport; its `queue` + plain ETH ping path lets a rejected fulfillment fail only
that ping.
