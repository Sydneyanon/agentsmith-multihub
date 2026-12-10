# Proof for A-01

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A01_cancelForfeitsPurchasedProceeds' -vv
```

Output (verbatim, 2026-12-10T08:55:37Z):

    Ran 1 test for test/review/A/AClaims.t.sol:AClaimsTest
    [PASS] test_A01_cancelForfeitsPurchasedProceeds() (gas: 662269)
    Logs:
      purchased (uncollected) token1 before cancel 494755096227367452
      proceeds collectable after cancel 0
      TWAMM saved token1 (stranded) 494755096227367453
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 4.63ms (613.72µs CPU time)
    
    Ran 1 test suite in 8.59ms (4.63ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
