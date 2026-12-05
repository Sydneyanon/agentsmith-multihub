# Reentrancy in onERC721Received corrupts collateral token-config debt shares

Finding: `V3Vault._cleanupLoan` performs an external `safeTransferFrom` of the
old position NFT to the loan owner. In `onERC721Received`'s transform/replace
branch this external call happens BEFORE the new position's collateral is
credited via `_updateAndCheckCollateral`. A malicious owner re-enters during
that transfer and sends a second replacement position, triggering a nested
`onERC721Received` replacement. The nested cleanup deletes the intermediate
loan, so the outer collateral credit becomes a no-op and the debt shares that
were "moved" onto the surviving position are never added to
`tokenConfigs[token].totalDebtShares`. The per-collateral debt accounting is
left permanently under-counted.

## Tests

- `test_preExploitAccountingConsistent` — Non-proof sanity check. Before any
  exploit, `tokenConfigs[tokenA].totalDebtShares` equals the sum of the debt
  shares of the two live loans backed by `tokenA`. Passes on both the
  vulnerable and the fixed contract.

- `test_reentrancyUndercountsCollateralDebtShares` — Proof test. Runs the
  reentrant nested-replacement exploit, then asserts that
  `tokenConfigs[tokenA].totalDebtShares` is strictly LESS than the real total
  debt shares of the surviving loans (tokens 12 and 20). On the vulnerable
  contract the config is under-counted (2000e18 < 3000e18) so the assertion
  holds; on a fixed contract the config equals the real total (3000e18), so the
  `assertLt` fails at the assertion.
