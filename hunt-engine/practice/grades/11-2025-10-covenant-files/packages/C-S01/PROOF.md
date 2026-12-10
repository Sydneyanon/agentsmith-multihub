# Proof for C-S01

Replay 1 (the claim's proof): `forge test --match-path test/review/P2/ProveP2C.t.sol --match-test test_CS01_staleEtwapAfterFullExitBlocksPartialRedeems -vv`

    No files changed, compilation skipped
    
    Ran 1 test for test/review/P2/ProveP2C.t.sol:ProveP2Etwap
    [PASS] test_CS01_staleEtwapAfterFullExitBlocksPartialRedeems() (gas: 10625423)
    Logs:
      ETWAP before eve exits: 999738962556145301183
      ETWAP after the new deposits: 995129845144593092491
      seconds alice waited for a 10% redeem: 13800
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 13.59ms (10.56ms CPU time)
    
    Ran 1 test suite in 14.50ms (13.59ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)

Replay 2 (strengthening test, victim loss through a price drop): `forge test --match-path test/review/R2/StrengthCR2.t.sol --match-test test_CS01_leveragedHolderLockedThroughPriceDrop -vv`

    No files changed, compilation skipped
    
    Ran 1 test for test/review/R2/StrengthCR2.t.sol:StrengthCR2Etwap
    [PASS] test_CS01_leveragedHolderLockedThroughPriceDrop() (gas: 19013543)
    Logs:
      aTokens alice sells (1/4 of hers): 1365350170
      X0: control, sold at t0 (wei WETH): 458709033010270098
      X1: frozen, sold after freeze, price -5% (wei WETH): 347054794957972552
      X1': frozen, sold after freeze, no price move (wei WETH): 458708855509040868
      seconds frozen with the drop: 15600
      seconds frozen without the drop: 15600
      loss X0 - X1 (wei WETH): 111654238052297546
      loss in bps of X0: 2434
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 19.44ms (17.44ms CPU time)
    
    Ran 1 test suite in 21.25ms (19.44ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
