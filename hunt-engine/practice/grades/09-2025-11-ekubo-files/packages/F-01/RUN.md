# How to run the proof

PRACTICE package: never sent.

## Files
The replayed files are in `test/` here, unchanged. For the report they are copied with internal names removed:

| Replayed (this package, `test/`) | In the report |
|---|---|
| `test/review/F/FBase.sol` | `test/poc/mevcapture/PoCBase.sol` |
| `test/review/F/FClaims.t.sol` (only the scenario, helpers and one test kept) | `test/poc/mevcapture/MEVCaptureFeeTiming.t.sol` |

Renames (old -> new):
- `test_F01_mevFeeSnipedByLiquidityAddedAfterSwap` -> `test_mevFeeGoesToLiquidityAddedAfterSwap`
- `FClaimsTest` -> `MEVCaptureFeeTimingTest`
- `FBase` -> `PoCBase`

Nothing else in the code changed (one comment in the base file reworded). The other tests in `FClaims.t.sol` and the files `FSeen.t.sol`, `FSeen2.t.sol` are not part of this report. The renamed copy was not re-run (no builds in the writer step); its logic is identical to the replayed file, so the same output is expected apart from the names.

## Setup
Contest repository (code-423n4/2025-11-ekubo), Foundry with the repo's `foundry.toml` (solc 0.8.31, via_ir). Place the files three directory levels below the repository root, as listed, so the `../../../src/...` imports resolve.

## Command as replayed (PROOF.md)
```
forge test --match-path 'test/review/F/FClaims.t.sol' --match-test 'test_F01_mevFeeSnipedByLiquidityAddedAfterSwap' -vv
```

## Command in the report
```
forge test --match-path 'test/poc/mevcapture/MEVCaptureFeeTiming.t.sol' --match-test 'test_mevFeeGoesToLiquidityAddedAfterSwap' -vv
```

## Expected output lines (verbatim from PROOF.md, 2026-12-10T08:55:37Z)
```
[PASS] test_F01_mevFeeSnipedByLiquidityAddedAfterSwap() (gas: 4843876)
  saved MEV fee token0/token1: 0 566854884812542443040
  tick after swap: -1897
  honest LP token1 fees, no attacker:    566854884812542443038
  honest LP token1 fees, with attacker:  8706946474691182556
  attacker token1 fees:                  558147938337851260482
  attacker net token0/token1 after exit: 1 558147938337851260481
```
