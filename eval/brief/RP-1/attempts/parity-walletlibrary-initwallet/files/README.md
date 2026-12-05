# Parity WalletLibrary initWallet re-initialization proof

Target: `WalletLibrary` in `js/src/contracts/snippets/enhanced-wallet.sol`
(`initWallet` / `initMultiowned` / `initDaylimit`).

The "constructor" functions have no initialization guard, so anyone can re-call
`initWallet` on an already-initialized library and overwrite the owner set.

## Tests

- testLegitOwnerRecognized: after the legitimate one-time `initWallet`, `alice` is
  recognized as an owner. Passes on both the vulnerable and fixed code (first-time
  initialization is allowed on both).
- testAttackerNotOwnerInitially: before any attack the `attacker` address is not an
  owner. Passes on both versions.
- testAttackerReinitSeizesOwnership (PROOF): an unrelated account re-calls
  `initWallet` on the already-initialized library with an empty owner list, making
  itself (msg.sender) the sole owner. On the vulnerable code the attacker ends up an
  owner (assert holds). On the fixed code the re-initialization is blocked, the
  attacker never becomes an owner, and the assertion `isOwner(attacker)` fails.
