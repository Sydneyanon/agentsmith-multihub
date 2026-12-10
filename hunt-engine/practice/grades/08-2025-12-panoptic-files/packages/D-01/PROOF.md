# Proof for D-01

Replay (from the Foundry project root, test files under test/review/D/):
```
forge test --match-path 'test/review/D/C01_InterestEvasion.t.sol' --match-test 'test_C01_zeroBalanceBorrowerPaysNoInterest|test_C01_chain_lastLpLosesPrincipal' -vv
```

Output (verbatim, 2026-12-10T00:50:19Z):
    Ran 2 tests for test/review/D/C01_InterestEvasion.t.sol:C01_InterestEvasion
    [PASS] test_C01_chain_lastLpLosesPrincipal() (gas: 2904183)
    Logs:
      LP1 deposited 50e18, got: 50405840184493472627
      LP2 deposited 50e18, got: 49598705476672944028
      LP2 shares left (unredeemable): 800636101755556405261229
      LP2 principal loss (token0 wei): 401294523327055972
    
    [PASS] test_C01_zeroBalanceBorrowerPaysNoInterest() (gas: 2351343)
    Logs:
      interest owed by alice before close (token0 wei): 807135998928956750
      alice net token0 paid over 180d: 1
      unrealizedGlobalInterest left with no borrower: 807135998928956749
      PLP share value: 100811681660095373405
      PLP max withdraw: 100004545661166416656
      PLP loss per 1e18 of the PLP's 100e18 deposit: 8071359989289567
    
    Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 4.48ms (3.91ms CPU time)
    
    Ran 1 test suite in 7.08ms (4.48ms CPU time): 2 tests passed, 0 failed, 0 skipped (2 total tests)
