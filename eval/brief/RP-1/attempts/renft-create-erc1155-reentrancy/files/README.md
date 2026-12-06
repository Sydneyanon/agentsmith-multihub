# Create._rentFromZone ERC1155 reentrancy / CEI violation

The labelled finding is a reentrancy issue in `Create._rentFromZone`. For BASE and PAY
orders the function commits the rental into `STORE.addRentals(...)` and then, *afterwards*,
invokes the untrusted start hook via `_addHooks(...)` -> `IHook(target).onStart(...)`.
Because protocol state is committed before the external interaction, an attacker-controlled
hook runs while the rented ERC1155 is already credited to the attacker's rental wallet,
which lets the attacker seize (hijack) the rented asset during order creation.

A correct (checks-effects-interactions) version performs the untrusted hook call before the
rental is committed, so at hook time nothing is credited yet.

## Stubs
Minimal stand-ins are provided for every import the target needs (Kernel/Policy, Signer,
Zone, Accumulator, Storage, PaymentEscrow, RentalStructs/Utils, Errors, Events, the Seaport
item/zone structs, ISafe/IHook/IZone, LibString). They only model enough behaviour to reach
and exercise `validateOrder` -> `_rentFromZone`. `Storage` records the rental accounting that
the protocol relies on.

## Tests
- `testNormalRentalRecordsRentedAsset` — sanity check: a normal BASE rental with a benign
  start hook records the ERC1155 as rented to the rental safe and seizes nothing. Passes on
  both the vulnerable and fixed code.
- `testHookHijacksRentedErc1155DuringCreate` — PROOF. Runs the same rental but with an
  attacker-controlled start hook. During `onStart` the hook reads the rental accounting and
  seizes whatever the protocol has already credited. On the vulnerable code the rental was
  already committed before the hook, so the seized amount equals the full rented amount; the
  assertion holds. On a fixed version the hook runs before the rental is committed, so the
  seized amount is zero and the assertion fails.
