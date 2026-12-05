# NextGenCore.mint reentrancy proof

`NextGenCore.mint` increments the per-address mint counter
(`tokensMintedPerAddress` / `tokensMintedAllowlistAddress`) only AFTER
`_mintProcessing`, which calls `_safeMint` and therefore the recipient's
`onERC721Received`. A malicious recipient reenters the minting flow during that
callback, while the counter is still stale, and mints more than its per-address
allowance.

The `MinterStub` gates each mint by reading the core's own
`retrieveTokensMintedPublicPerAddress` counter (as the real MinterContract does)
and skips without reverting when the cap is reached.

## Tests

- `test_reentrancyMintsBeyondPerAddressCap` (PROOF): starts one cap-respecting
  public mint (cap = 1 per address). On the vulnerable code the attacker reenters
  before the counter is bumped and ends up owning 2 tokens; the assertion
  `balanceOf(attacker) == 2` holds. On the fixed (checks-effects) code the counter
  is set before the callback, the reentrant attempt is skipped by the cap, the
  attacker owns 1 token, and the assertion fails.
- `test_honestMintRespectsCap`: an honest, non-reentering recipient receives
  exactly 1 token under the cap. Passes on both versions.
- `test_circulationSupplyAfterHonestMint`: circulation supply is 1 after a single
  honest mint. Passes on both versions.
