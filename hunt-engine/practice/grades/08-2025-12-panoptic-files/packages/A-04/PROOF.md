# Proof for A-04

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/A04_BuilderWalletInit.t.sol' --match-test 'test_A04_anyoneCanReinitAndSweep' -vv
```

Output (verbatim, 2026-12-10T00:50:18Z):
    Ran 1 test for test/review/A/A04_BuilderWalletInit.t.sol:A04_BuilderWalletInit
    [PASS] test_A04_anyoneCanReinitAndSweep() (gas: 1353771)
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 3.46ms (311.96µs CPU time)
    
    Ran 1 test suite in 4.85ms (3.46ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
