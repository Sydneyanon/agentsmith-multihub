# Proof for A-01

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/A01_BuilderCode.t.sol' --match-test 'test_A01_anyBuilderCodeReverts' -vv
```

Output (verbatim, 2026-12-10T00:50:17Z):
    Ran 1 test for test/review/A/A01_BuilderCode.t.sol:A01_BuilderCode
    [PASS] test_A01_anyBuilderCodeReverts() (gas: 1032052)
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 8.10ms (1.15ms CPU time)
    
    Ran 1 test suite in 10.83ms (8.10ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
