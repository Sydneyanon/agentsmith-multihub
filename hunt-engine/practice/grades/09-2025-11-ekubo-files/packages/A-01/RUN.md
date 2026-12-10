# How to run the proof

PRACTICE package: never sent. Tier: PROBABLE (TIER.txt).

## Files
The replayed files are in `test/` here, unchanged. For the report they are copied with internal names removed:

| Replayed (this package, `test/`) | In the report |
|---|---|
| `test/review/A/ABase.sol` | `test/poc/twamm/PoCBase.sol` |
| `test/review/A/AClaims.t.sol` (only this test kept) | `test/poc/twamm/TWAMMCancelProceeds.t.sol` |

Renames (old -> new):
- `test_A01_cancelForfeitsPurchasedProceeds` -> `test_fullCancelDropsUncollectedProceeds`
- `AClaimsTest` -> `TWAMMCancelProceedsTest`
- `ABase` -> `PoCBase`
- `AToken` -> `PlainERC20`

The claim-id comment above the test was reworded; no code line changed otherwise (the renamed base was diffed against `test/ABase.sol`: identical apart from the two names). The control test `test_A01_control_collectThenCancel` is in the same file but its output is not in PROOF.md, so the report does not use it. The renamed copy was not re-run (no builds in the writer step).

## Setup
Contest repository (code-423n4/2025-11-ekubo), Foundry with the repo's `foundry.toml` (solc 0.8.31, via_ir). Keep the files three directory levels below the repository root so the `../../../src/...` imports resolve.

## Command as replayed (PROOF.md)
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A01_cancelForfeitsPurchasedProceeds' -vv
```

## Command in the report
```
forge test --match-path 'test/poc/twamm/TWAMMCancelProceeds.t.sol' --match-test 'test_fullCancelDropsUncollectedProceeds' -vv
```

## Expected output lines (verbatim from PROOF.md, 2026-12-10T08:55:37Z)
```
[PASS] test_A01_cancelForfeitsPurchasedProceeds() (gas: 662269)
  purchased (uncollected) token1 before cancel 494755096227367452
  proceeds collectable after cancel 0
  TWAMM saved token1 (stranded) 494755096227367453
```
