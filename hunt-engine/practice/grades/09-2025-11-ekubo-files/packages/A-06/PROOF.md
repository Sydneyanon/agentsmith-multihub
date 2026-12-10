# Proof for A-06

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/AClaims.t.sol' --match-test 'test_A06_startNowOrderStealsHistoricalProceeds' -vv
```

Output (verbatim, 2026-12-10T08:55:37Z):

    Ran 1 test for test/review/A/AClaims.t.sol:AClaimsTest
    [PASS] test_A06_startNowOrderStealsHistoricalProceeds() (gas: 968146)
    Logs:
      bob's (victim) accrued proceeds, token0 44348215618933850797
      attacker sale rate / victim sale rate 6543114240000000000000000 6553600000000000000000000
      attacker collected token0 after 1 second 44278635867140040964
      attacker net token0 / net token1 (wei)
      44278635867140040964
      -5408203125000000
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 5.28ms (1.82ms CPU time)
    
    Ran 1 test suite in 6.43ms (5.28ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
