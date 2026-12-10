# Proof for F-01

Replay (from the Foundry project root, test files under test/review/F/):
```
forge test --match-path 'test/review/F/FClaims.t.sol' --match-test 'test_F01_mevFeeSnipedByLiquidityAddedAfterSwap' -vv
```

Output (verbatim, 2026-12-10T08:55:37Z):

    Ran 1 test for test/review/F/FClaims.t.sol:FClaimsTest
    [PASS] test_F01_mevFeeSnipedByLiquidityAddedAfterSwap() (gas: 4843876)
    Logs:
      saved MEV fee token0/token1: 0 566854884812542443040
      tick after swap: -1897
      saved MEV fee token0/token1: 0 566854884812542443040
      tick after swap: -1897
      honest LP token1 fees, no attacker:    566854884812542443038
      honest LP token1 fees, with attacker:  8706946474691182556
      attacker token1 fees:                  558147938337851260482
      attacker net token0/token1 after exit: 1 558147938337851260481
    
    Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.23ms (3.55ms CPU time)
    
    Ran 1 test suite in 8.16ms (6.23ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
