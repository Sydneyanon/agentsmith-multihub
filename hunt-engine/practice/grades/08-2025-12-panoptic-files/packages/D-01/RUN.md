# Run instructions (PRACTICE: never sent)

## Renames (internal name -> name used in REPORT.md)
- `test_C01_zeroBalanceBorrowerPaysNoInterest` -> `test_zeroBalanceBorrowerPaysNoInterest`
- `test_C01_chain_lastLpLosesPrincipal` -> `test_lastLpLosesPrincipalToUnpaidInterest`
- `test_C01_control_borrowerPaysInterest` -> `test_controlBorrowerWithSharesPaysInterest` (not replayed)
- test contract: `C01_InterestEvasion` -> `ZeroBalanceInterestEvasion`
- test file: `test/review/D/C01_InterestEvasion.t.sol` -> `test/foundry/ZeroBalanceInterestEvasion.t.sol`
- base contract `BaseC` -> `PanopticV4Base` in a submitted copy.

Note: the replayed file carries a `C01` prefix from the reviewer's own numbering; it is unrelated to package C-01.

## Files
`test/C01_InterestEvasion.t.sol` (the tests) and `test/BaseC.sol` (real PoolManager, SFPM V4, PanopticFactoryV4,
RiskEngine with the README constructor arguments; solmate `MockERC20` tokens; v4-core test routers).
`C02_RateAtTargetSameEpoch.t.sol` belongs to package D-02.

## Where it goes
Replayed from the Foundry project root with the files under `test/review/D/`. For submission, place the renamed test and
base in `test/foundry/`.

## Setup
`forge build`. No fork, no RPC.

## Command (as replayed)
```
forge test --match-path 'test/review/D/C01_InterestEvasion.t.sol' --match-test 'test_C01_zeroBalanceBorrowerPaysNoInterest|test_C01_chain_lastLpLosesPrincipal' -vv
```

## Expected output (verbatim from PROOF.md, 2026-12-10T00:50:19Z)
```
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
```
