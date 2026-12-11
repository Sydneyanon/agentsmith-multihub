# Proof for B-01

Replay: `forge test --match-path 'test/review/B/*' --match-test 'test_B01_' -vv` (output verbatim, compiler warnings removed)

    No files changed, compilation skipped
    
    Ran 3 tests for test/review/B/ReviewB_Router.t.sol:ReviewB_Router
    [PASS] test_B01_control_sameRouteWorksWithLotSizeOne() (gas: 4778550)
    [PASS] test_B01_routeClobBuyThenClobSellRevertsWithLotSize() (gas: 4689006)
    [PASS] test_B01_routeUniThenClobSellReverts() (gas: 3012642)
    Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 7.62ms (4.74ms CPU time)
    
    Ran 1 test for test/review/B/ReviewB_CLOB.t.sol:ReviewB_CLOB
    [PASS] test_B01_fokRevertsOnSubLotRemainder() (gas: 2811690)
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 9.12ms (1.18ms CPU time)
    
    Ran 2 test suites in 11.16ms (16.74ms CPU time): 4 tests passed, 0 failed, 0 skipped (4 total tests)
