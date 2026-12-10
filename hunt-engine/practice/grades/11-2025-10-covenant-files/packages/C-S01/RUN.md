# How to run the proof

## Where the test goes
Contest repository `code-423n4/2025-10-covenant` (scope commit d5ebe44): save `test/StaleEtwapFreeze.t.sol` from this
package as `test/poc/StaleEtwapFreeze.t.sol`. It is self-contained (its own setup and helpers) and uses the repository's
remappings (`forge-std`, `@openzeppelin/`, `src/`).

## Setup
- Foundry. The README tested with forge 1.3.5; our replay used forge 1.10.1 and solc 0.8.30 (the repo's `foundry.toml` pins 0.8.30).
- `forge build` in the repository root.

## Run command (as in the report)
```bash
forge test --match-path test/poc/StaleEtwapFreeze.t.sol -vv
```

Our own replay of the renamed file (engine testbed, same source tree; the folder was removed afterwards):
```bash
cd hunt-engine/runs/2025-10-covenant-20261210-155007/testbed
FOUNDRY_ALLOW_PATHS='["/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/workspace"]' \
  forge test --remappings "src=/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/workspace/src/" \
  --match-path test/review/W/StaleEtwapFreeze.t.sol -vv
```

## Expected output
```
[PASS] test_fullExitLeavesStaleEtwapAndFreezesNextDepositors() (gas: 10625505)
Logs:
  ETWAP before eve exits: 999738962556145301183
  ETWAP after the new deposits: 995129845144593092491
  seconds alice waited for a 10% redeem: 13800

[PASS] test_leveragedHolderFrozenThroughPriceDropSellsForLess() (gas: 19013503)
Logs:
  aTokens alice sells (1/4 of hers): 1365350170
  X0: control, sold at t0 (wei WETH): 458709033010270098
  X1: frozen, sold after freeze, price -5% (wei WETH): 347054794957972552
  X1': frozen, sold after freeze, no price move (wei WETH): 458708855509040868
  seconds frozen with the drop: 15600
  seconds frozen without the drop: 15600
  loss X0 - X1 (wei WETH): 111654238052297546
  loss in bps of X0: 2434

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 33.92ms (39.38ms CPU time)
```
Every logged value is identical to the two replays in PROOF.md (only the names and the gas, by a few units, differ).

## Renames (internal name -> report name)
- `test_CS01_staleEtwapAfterFullExitBlocksPartialRedeems` -> `test_fullExitLeavesStaleEtwapAndFreezesNextDepositors`
- `test_CS01_leveragedHolderLockedThroughPriceDrop` -> `test_leveragedHolderFrozenThroughPriceDropSellsForLess`
- `ProveP2Etwap` -> `StaleEtwapFreezeTest`
- `StrengthCR2Etwap` -> `StaleEtwapFreezeTest`
- `BaseC` -> `StaleEtwapFreezeTest`
- `MockFeedC` -> `MockChainlinkFeed`
- `TokC` -> `TestToken`
- `ProveP2C.t.sol` + `StrengthCR2.t.sol` + `BaseC.sol` merged into `StaleEtwapFreeze.t.sol` (test bodies unchanged except
  names, comments, `_price(2850e8)` written as `feed.set(2850e8)`, and the swap helper `_trySwapC` replaced by `_trySwap`,
  which makes the same call and also returns the amount).

## Fix check (run once, then deleted)
With the diff from the report applied to a copy of `src/`, a check test (eve exits in full, Alice deposits 10 WETH 12 s
later, 12 s after that she redeems 10% and sells 1% of her aTokens for base) passed; the same check failed on the
unpatched code with `ETWAP restarted: 995129845144593092491 != 0`. On the patched copy the two PoC tests fail as expected
(`E_LEX_MintCapExceeded` at Bob's same-block deposit, and `frozen: alice cannot sell at t0`), and a fresh-market control
still passes.
