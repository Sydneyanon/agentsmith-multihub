# Proof for A-02

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A02_routerRemainderDrainedByAnyone' -vv
```

Output (verbatim, 2026-12-10T12:06:22Z):

    Ran 1 test for test/review/A/AClaims.t.sol:AClaimsTest
    [PASS] test_A02_routerRemainderDrainedByAnyone() (gas: 595368)
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 2.27ms (586.72µs CPU time)
    
    Ran 1 test suite in 6.88ms (2.27ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
