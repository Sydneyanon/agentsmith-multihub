# Proof for A-02

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/A02_BuilderSplit.t.sol' --match-test 'test_A02_builderCommissionNotFullyCharged' -vv
```

Output (verbatim, 2026-12-10T00:50:17Z):
    Ran 1 test for test/review/A/A02_BuilderSplit.t.sol:A02_BuilderSplit
    [PASS] test_A02_builderCommissionNotFullyCharged() (gas: 1250203)
    Logs:
      shares paid, no builder code      10000000000000000000000
      shares burned (to PLPs), no code  10000000000000000000000
      shares paid, builder code         9000000000000000000000
        -> risk engine (protocol)       6500000000000000000000
        -> builder wallet               2500000000000000000000
        -> burned (PLPs)                0
      PLP loss per mint, shares         1000000000000000000000
      PLP loss per mint, token0 wei     1000000000000000
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 5.36ms (2.34ms CPU time)
    
    Ran 1 test suite in 6.13ms (5.36ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
