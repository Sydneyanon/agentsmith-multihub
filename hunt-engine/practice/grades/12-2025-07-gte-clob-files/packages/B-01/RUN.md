# How to run the proof

PRACTICE package: never sent.

## Where the tests go
Repository: code-423n4/2025-07-gte-clob at the scope commit (here: the run's `testbed/`, a copy of `workspace/` with deps built).
Copy the two renamed files from this package's `test/` folder into the repo, for example:

- `test/FokSubLotRemainder.t.sol` to `test/c4-poc/FokSubLotRemainder.t.sol` (imports `test/c4-poc/PoCTestBase.t.sol`)
- `test/RouterFokLotSize.t.sol` to `test/c4-poc/RouterFokLotSize.t.sol` (imports `test/router/utils/RouterTestBase.t.sol`)

The folder does not matter to the command below. The writer's replay ran them from the scratch folder
`testbed/test/review/W/` (deleted afterwards), which is why the pasted output names that path.

## Setup
```
export PATH=$PATH:$HOME/.foundry/bin
cd hunt-engine/runs/2025-07-gte-clob-20261210-212609/testbed
```
No extra dependencies; the repo's own `forge build` setup is enough.

## Run
```
forge test --match-contract 'FokSubLotRemainder|RouterFokLotSize' -vv
```

## Expected output (writer's replay, 2026-12-11, second run so compilation was cached)
```
No files changed, compilation skipped

Ran 1 test for test/review/W/FokSubLotRemainder.t.sol:FokSubLotRemainder
[PASS] test_fokSellRevertsWhenOnlySubLotDustIsUnfilled() (gas: 2811691)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.07ms (946.83µs CPU time)

Ran 3 tests for test/review/W/RouterFokLotSize.t.sol:RouterFokLotSize
[PASS] test_controlSameRouteSucceedsWithLotSizeOne() (gas: 4778572)
[PASS] test_routeClobBuyThenClobSellRevertsOnFeeDust() (gas: 4689049)
[PASS] test_routeUniV2ThenClobSellReverts() (gas: 3012597)
Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 6.43ms (3.00ms CPU time)

Ran 2 test suites in 7.41ms (12.49ms CPU time): 4 tests passed, 0 failed, 0 skipped (4 total tests)
```
Gas differs from the original replay in `PROOF.md` by a few units because the function names are longer; the
assertions are unchanged.

## Renames (internal name, then the name used in REPORT.md)
- `ReviewB_CLOB` -> `FokSubLotRemainder` (contract; file `ReviewB_CLOB.t.sol` -> `FokSubLotRemainder.t.sol`, B-01 test only, other claims' tests dropped)
- `ReviewB_Router` -> `RouterFokLotSize` (contract; file `ReviewB_Router.t.sol` -> `RouterFokLotSize.t.sol`, unrelated router test dropped)
- `test_B01_fokRevertsOnSubLotRemainder` -> `test_fokSellRevertsWhenOnlySubLotDustIsUnfilled`
- `test_B01_routeClobBuyThenClobSellRevertsWithLotSize` -> `test_routeClobBuyThenClobSellRevertsOnFeeDust`
- `test_B01_routeUniThenClobSellReverts` -> `test_routeUniV2ThenClobSellReverts`
- `test_B01_control_sameRouteWorksWithLotSizeOne` -> `test_controlSameRouteSucceedsWithLotSizeOne`

Other changes in the renamed copies: claim-id comments removed, `makeAddr("makerB01")`/`("takerB01")` labels changed
to `"maker"`/`"taker"`, unused imports (`Order`, `BookLib`) and the unused `_post` helper and `LimitPlacer` contract dropped.
Logic and assertions are identical. The original replay command was
`forge test --match-path 'test/review/B/*' --match-test 'test_B01_' -vv` (see `PROOF.md`).
