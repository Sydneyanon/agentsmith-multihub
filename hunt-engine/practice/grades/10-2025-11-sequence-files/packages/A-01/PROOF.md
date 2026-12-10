# Proof for A-01

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A01_allowanceToRouterSpentByAnyone' -vv
```

Output (verbatim, 2026-12-10T12:06:22Z):

    Ran 1 test for test/review/A/AClaims.t.sol:AClaimsTest
    [PASS] test_A01_allowanceToRouterSpentByAnyone() (gas: 301891)
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 1.92ms (361.77µs CPU time)
    
    Ran 1 test suite in 5.61ms (1.92ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
