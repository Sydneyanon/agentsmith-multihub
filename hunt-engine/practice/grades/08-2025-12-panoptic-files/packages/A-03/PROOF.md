# Proof for A-03

Replay (from the Foundry project root, test files under test/review/A/):
```
forge test --match-path 'test/review/A/A03_PhantomInterest.t.sol' --match-test 'test_A03_longsLeaveUncollectableInterest' -vv
```

Output (verbatim, 2026-12-10T00:50:17Z):
    Ran 1 test for test/review/A/A03_PhantomInterest.t.sol:A03_PhantomInterest
    [PASS] test_A03_longsLeaveUncollectableInterest() (gas: 4458187)
    Logs:
      netBorrows alice 5000000000000000001
      netBorrows bob   10000000000000000000
      s_assetsInAMM    20000000000000000000
      unrealized interest left (alice long 5e18) 4017841740941514
      tracked deposited assets  1199999999999999999998
      sum of share claims       1200003930330425826030
      totalAssets()             1200004017841740941514
      unbacked share claims (token0 wei) 3930330425826032
      last withdrawer share value 1000034169429733441364
      last withdrawer max out     1000030239099307615330
      last withdrawer loss (token0 wei) 3930330425826034
      loss per 1e18 of LP deposit (1000e18)  3930330425826
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.99ms (3.52ms CPU time)
    
    Ran 1 test suite in 8.62ms (6.99ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
