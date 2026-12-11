# How to run the proof

Repository: code-423n4/2025-07-gte-clob at commit 92a8839 (forge `1.2.3-stable` per the contest README).

1. `git clone https://github.com/code-423n4/2025-07-gte-clob && cd 2025-07-gte-clob`
2. Copy `test/SubAtomSlices.t.sol` from this package to `test/c4-poc/SubAtomSlices.t.sol` (it imports `test/c4-poc/PoCTestBase.t.sol`).
3. Run:

```bash
forge test --match-path test/c4-poc/SubAtomSlices.t.sol --match-test submissionValidity -vv
```

Both tests carry `submissionValidity` in their names, so the README's own command `forge test --match-test submissionValidity` also runs them.

## Renames (internal name -> name in the report)

- `test_D02_subAtomSlicesBuyAtHalfPrice` -> `test_submissionValidity_subAtomSlicesBuyAtHalfPrice`
- `test_DS_subAtomSlices_usdcLikeIsDust` -> `test_submissionValidity_sixDecimalQuoteSlicesAreDust`
- contract `ReviewD` -> `SubAtomSlicesPoC`; `TokDecD` -> `DecimalsToken`; `SlicerD` -> `Slicer`; actor `honest` -> `maker`; file `test/review/D/ReviewD.t.sol` -> `test/c4-poc/SubAtomSlices.t.sol`

The renamed, trimmed file (only the two tests above and their helpers; logic unchanged) was re-run on 2026-12-11 from a scratch
folder `test/review/W/` of the testbed (deleted afterwards). The original file as replayed is `test/ReviewD.t.sol`; its replay
is in `PROOF.md` (gas 25260618 / 7277567 there versus 25260342 / 7277357 after the rename; all logged values identical).

## Expected output (re-run, verbatim, compiler warnings removed)

```text
Ran 2 tests for test/review/W/SubAtomSlices.t.sol:SubAtomSlicesPoC
[PASS] test_submissionValidity_sixDecimalQuoteSlicesAreDust() (gas: 7277357)
Logs:
  gas for 100 slices: 4550359
  atoms gained (1e-6 USD each): 99

[PASS] test_submissionValidity_subAtomSlicesBuyAtHalfPrice() (gas: 25260342)
Logs:
  base bought (wei): 9945025000000000000
  quote paid (atoms, 2 decimals): 500
  fair cost at maker price (atoms): 995

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 44.42ms (42.91ms CPU time)

Ran 1 test suite in 48.91ms (44.42ms CPU time): 2 tests passed, 0 failed, 0 skipped (2 total tests)
```

At `test/c4-poc/SubAtomSlices.t.sol` the first line reads `Ran 2 tests for test/c4-poc/SubAtomSlices.t.sol:SubAtomSlicesPoC`; timings vary.
