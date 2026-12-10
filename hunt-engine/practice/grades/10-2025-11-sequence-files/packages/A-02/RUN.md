# How to run the proof (PRACTICE: never sent)

Repository: code-423n4/2025-11-sequence at commit 593987c (Foundry project root). No fork, no RPC: the test runs on a
local chain. Nothing here was built or run by the writer; the output below is the replay recorded in PROOF.md.

## Files
The replayed files are in this package's `test/` folder:
- `test/ABase.sol`: base contract (Multicall3 copy etched at 0xcA11bde05977b3631167028862bE2a173976CA11, test token,
  bridge and DEX stand-ins, real Sequence v3 wallet `Factory` and `Stage1Module`, `_run` helper that calls the wallet's
  `selfExecute` under `vm.prank(wallet)`).
- `test/AClaims.t.sol`: the claim tests; this report uses one of them.
- `test/ASentinel.t.sol`: unrelated sentinel checks, not needed for this report.

## As replayed (internal names)
Copy `test/ABase.sol` and `test/AClaims.t.sol` to `test/review/A/` in the contest repository, then:
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A02_routerRemainderDrainedByAnyone' -vv
```

## As shown in the report (renamed only; no logic changed; in-test comments trimmed in the report copy)
Renames:
- `test_A02_routerRemainderDrainedByAnyone` -> `test_feeRemainderInRouterTakenViaInjectAndCall`
- `AClaimsTest` -> `RouterDirectCallPoC`
- `ABase` -> `TrailsPoCBase`
- file `test/review/A/AClaims.t.sol` becomes `test/poc/RouterDirectCallPoC.t.sol`; file `test/review/A/ABase.sol`
  becomes `test/poc/TrailsPoCBase.sol` (update the import line `./ABase.sol` to `./TrailsPoCBase.sol`).

Command:
```
forge test --match-path 'test/poc/RouterDirectCallPoC.t.sol' --match-test 'test_feeRemainderInRouterTakenViaInjectAndCall' -vv
```

## Expected output
Recorded replay (PROOF.md, 2026-12-10T12:06:22Z), with only the names above substituted:
```
Ran 1 test for test/poc/RouterDirectCallPoC.t.sol:RouterDirectCallPoC
[PASS] test_feeRemainderInRouterTakenViaInjectAndCall() (gas: 595368)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 2.27ms (586.72µs CPU time)

Ran 1 test suite in 6.88ms (2.27ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```
The gas figure and timings come from the run under the old names; after the rename the gas can differ by a few units
(selector dispatch) and the timings will differ. Re-run once after renaming and paste the new lines before any real use.
