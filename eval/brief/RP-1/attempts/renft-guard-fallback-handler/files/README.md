# Proof: Guard missing `setFallbackHandler` validation (re-nft)

`Guard._checkTransaction` screens a fixed set of dangerous selectors (ERC721 /
ERC1155 transfers, `setApprovalForAll`, `safeBatchTransferFrom`, `setGuard`,
`enableModule`/`disableModule`) but never screens `setFallbackHandler(address)`.
A borrower controlling a rental Safe can therefore install an arbitrary
fallback handler and use it to move an actively-rented token out of the Safe,
hijacking the collectible they only borrowed.

## Harness

- `source/` holds minimal stubs for the target's imports (Kernel/Policy, the
  Storage module, the Safe `BaseGuard`/`Enum`, `IHook`, `LibString`,
  `RentalConstants`, `Errors`) plus the exploit mocks.
- `source/mocks/Mocks.sol` — `MockERC721` (the rented collectible) and
  `MockRentalSafe`, which routes a `setFallbackHandler` self-call through the
  Guard before applying it, exactly as a Safe's `execTransaction` would.

## Tests

- **test_proof_borrowerHijacksRentedToken** (proof): the borrower's rental Safe
  routes a `setFallbackHandler(maliciousHandler)` self-call through the Guard.
  The vulnerable Guard raises no objection, the handler is installed, and the
  borrower drains the actively-rented ERC721 to themselves. Asserts the token's
  final owner is the borrower. On a Guard that screens `setFallbackHandler` the
  handler is never installed, so the token stays in the Safe and the ownership
  assertion no longer holds.

- **test_guardBlocksSetApprovalForAll** (control): shows the Guard's selector
  screening is functional — a `setApprovalForAll` transaction is rejected — so
  that `setFallbackHandler` passing through is a real omission, not a dead
  Guard. Behaves identically on vulnerable and fixed code.
