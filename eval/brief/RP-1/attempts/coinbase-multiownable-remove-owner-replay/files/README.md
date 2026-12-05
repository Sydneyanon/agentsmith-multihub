# coinbase-multiownable-remove-owner-replay

Harness: `src/ReplayableWallet.sol` inherits `MultiOwnable`, initializes owners in its constructor and,
like CoinbaseSmartWallet, has a no-op fallback/receive.

Tests (`test/RemoveOwnerReplay.t.sol`):

- `test_replayedRemoveDeletesWrongOwner` (proof): the same account on two chains has different chain-specific
  owners at index 2. The replayable `removeOwnerAtIndex(2)` meant for chain A's owner is replayed on chain B
  and removes chain B's unrelated owner (`isOwnerAddress` false, `ownerAtIndex(2)` empty). On a fix that binds
  the removal to the owner bytes, chain B's owner stays and the assertion fails.
- `test_chainSpecificSetup`: sanity check of the setup: each chain holds its own chain-specific owner at index 2.
