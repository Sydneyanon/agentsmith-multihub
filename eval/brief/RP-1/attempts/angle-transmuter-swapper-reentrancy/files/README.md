# angle-transmuter Swapper._swap reentrancy

Stub tree reproducing the labelled reentrancy in `Swapper._swap`. Only `Swapper.sol`
is the real target; everything else is a minimal mock so the facet compiles and runs
in isolation (diamond storage via `LibStorage`, a 1:1 oracle, zero fees, one accepted
collateral).

## Tests

- `testSingleBurnTransfersOnce` — baseline. With the collateral token's recipient hook
  disarmed, one top-level `swapExactInput` burn pays out exactly one collateral tranche
  (`AMOUNT`). Passes on both the vulnerable and fixed code.

- `testReentrantBurnDoublesCollateral` — PROOF. The collateral token sends a bare wei to
  the recipient during its `transfer`, which fires the attacker's `receive` and re-enters
  `swapExactInput` for a second burn before the first returns. On the vulnerable code both
  burns execute, so the attacker ends with two payouts (`2 * AMOUNT`). On fixed code the
  re-entrant swap reverts (the guard); that revert is swallowed by the value-send, the
  outer burn finishes normally with a single payout, and the final balance assertion fails.
