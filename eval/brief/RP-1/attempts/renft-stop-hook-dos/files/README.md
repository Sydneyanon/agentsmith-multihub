# renft-stop-hook-dos

Tests in `test/StopHookDoS.t.sol`:

- `test_hookBlocksStopRent_assetsLocked` (proof): a BASE rental of an ERC721 carries a hook that was
  approved for stop when the rental was made; its `onStop` status is later disabled (and the hook's
  `onStop` reverts). Long after expiry the lender tries to stop the rental twice. `Stop._removeHooks`
  reverts on the disabled hook, so `stopRent` can never succeed: the NFT stays in the renter's safe,
  the rental is never removed from Storage and the payment is never settled.
- `test_control_stopWithoutHook`: the same rental without a hook stops normally: NFT returned to the
  lender, rental removed from Storage, payment settled. Shows the setup and stop path work.

Stubs under `src/` and `lib/` replace the project's modules, kernel, packages and libraries with minimal
versions (Storage, PaymentEscrow, Kernel/Policy, Signer, Accumulator, Reclaimer, a mock Safe that
returns ERC721 items to the lender when the stop module reclaims them).
