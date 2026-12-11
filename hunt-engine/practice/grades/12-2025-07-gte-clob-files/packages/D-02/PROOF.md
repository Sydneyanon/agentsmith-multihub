# Proof for D-02

Replay: `forge test --match-path test/review/D/ReviewD.t.sol --match-test 'test_D02_subAtomSlicesBuyAtHalfPrice|test_DS_subAtomSlices_usdcLikeIsDust' -vv` (output verbatim, compiler warnings removed)

    No files changed, compilation skipped
    
    Ran 2 tests for test/review/D/ReviewD.t.sol:ReviewD
    [PASS] test_D02_subAtomSlicesBuyAtHalfPrice() (gas: 25260618)
    Logs:
      base bought (wei): 9945025000000000000
      quote paid (atoms, 2 decimals): 500
      fair cost at maker price (atoms): 995
    
    [PASS] test_DS_subAtomSlices_usdcLikeIsDust() (gas: 7277567)
    Logs:
      gas for 100 slices: 4550359
      atoms gained (1e-6 USD each): 99
    
    Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 45.87ms (44.95ms CPU time)
    
    Ran 1 test suite in 50.99ms (45.87ms CPU time): 2 tests passed, 0 failed, 0 skipped (2 total tests)
