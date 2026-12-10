# Proof for B-01

Replay: `forge test --match-path test/review/B/PythArbB.t.sol --match-test test_B01_staleThenUpdateArbitrage -vv` (run from the testbed with FOUNDRY_ALLOW_PATHS and the src remapping; output below verbatim, compiler warnings removed)

    No files changed, compilation skipped
    
    Ran 1 test for test/review/B/PythArbB.t.sol:PythArbB
    [PASS] test_B01_staleThenUpdateArbitrage() (gas: 1152248)
    Logs:
      eve profit (wei WETH): 33762245147382047
      alice exit without attack: 100000000000000000000
      alice exit with attack: 99966237754852617953
      alice loss (wei WETH): 33762245147382047
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.67ms (1.13ms CPU time)
    
    Ran 1 test suite in 12.08ms (6.67ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
