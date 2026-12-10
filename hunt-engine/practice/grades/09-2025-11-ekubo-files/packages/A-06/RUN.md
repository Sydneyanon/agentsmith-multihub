# How to run the proof

PRACTICE package: never sent. Tier: PROBABLE (TIER.txt).

## Files
The replayed files are in `test/` here, unchanged. For the report they are copied with internal names removed:

| Replayed (this package, `test/`) | In the report |
|---|---|
| `test/review/A/ABase.sol` | `test/poc/twamm/PoCBase.sol` |
| `test/review/A/AClaims.t.sol` (only this test kept) | `test/poc/twamm/TWAMMStartNowOrder.t.sol` |

Renames (old -> new):
- `test_A06_startNowOrderStealsHistoricalProceeds` -> `test_orderStartingNowCollectsPoolHistoryProceeds`
- `AClaimsTest` -> `TWAMMStartNowOrderTest`
- `ABase` -> `PoCBase`
- `AToken` -> `PlainERC20`

Comments that named the claim id or "Carol (bob here)" were reworded; no code line changed otherwise. `AOracle.t.sol`, `ASound.t.sol` and the other tests in `AClaims.t.sol` are not part of this report. The renamed copy was not re-run (no builds in the writer step); its logic is identical, so the same output is expected apart from the names.

## Setup
Contest repository (code-423n4/2025-11-ekubo), Foundry with the repo's `foundry.toml` (solc 0.8.31, via_ir). Keep the files three directory levels below the repository root so the `../../../src/...` imports resolve. `deployCodeTo` uses the artifact `src/extensions/TWAMM.sol:TWAMM`.

## Command as replayed (PROOF.md)
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A06_startNowOrderStealsHistoricalProceeds' -vv
```

## Command in the report
```
forge test --match-path 'test/poc/twamm/TWAMMStartNowOrder.t.sol' --match-test 'test_orderStartingNowCollectsPoolHistoryProceeds' -vv
```

## Expected output lines (verbatim from PROOF.md, 2026-12-10T08:55:37Z)
```
[PASS] test_A06_startNowOrderStealsHistoricalProceeds() (gas: 968146)
  bob's (victim) accrued proceeds, token0 44348215618933850797
  attacker sale rate / victim sale rate 6543114240000000000000000 6553600000000000000000000
  attacker collected token0 after 1 second 44278635867140040964
  attacker net token0 / net token1 (wei)
  44278635867140040964
  -5408203125000000
```
