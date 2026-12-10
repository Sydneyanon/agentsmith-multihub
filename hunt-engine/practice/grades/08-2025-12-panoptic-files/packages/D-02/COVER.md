PRACTICE: never sent.

# Cover note: same-block accruals re-apply IRM adaptation

## What it is
`_borrowRate` measures elapsed time from the 4-second-rounded epoch and the tracker stores the adapted `rateAtTarget` on
every accrual, so at a timestamp that is not a multiple of 4 each extra `accrueInterest()` adapts the rate again with no
time passing. 100,000 calls in the test lower `rateAtTarget` from 1,268,342,306 to 976,344,234 and cut lenders' next-30-day
interest by 146,724,448,100,356,830 wei (23.04%).

## Why it is valid under the rules
- README Interest Rate Model invariant (line 440): "The adaptive rate (`rateAtTarget`) compounds at speed
  `ADJUSTMENT_SPEED * error` per second". Here it compounds per call.
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9).
- Known issues: the protocol-parameters item (line 75) only says constants may change; the oracle items are about price
  manipulation, not the IRM. Nethermind and V12 lists: nothing on rate adaptation timing.

## What a judge may push back on
1. "Not feasible: 100,000 calls is 4.3e9 gas, far over a block." Answer: the report says so plainly; the effect is per
   call (the second test shows one extra call moves the rate), and calls across many transactions at timestamps that are
   not multiples of 4 add up because `elapsed` is measured from the rounded epoch each time; the test does not show the
   multi-transaction version. Medium-weak: a judge may call the economic cost too high on mainnet (43,373 gas per call) and
   downgrade to Low. This is the main risk for this package.
2. "Rate drifts back over time." Answer: later accruals adapt from the moved value, capped at 4096 s each
   (`IRM_MAX_ELAPSED_TIME`), so the shift persists; the 30-day comparison in the test already includes that. Medium.
- Duplicate risk: low-moderate. Not a duplicate of any other package in this run (D-01 and A-03 are interest accounting,
  not rate adaptation).

## Eligibility notes
- Scope: `RiskEngine.sol` and `CollateralTracker.sol` in scope.
- Trusted roles: none; the caller has no position or deposit.
- Mocks: solmate `MockERC20` pool tokens (funded by `mint`); v4-core `PoolModifyLiquidityTest`. Disclosed in the report.
- The test comment's claim about mainnet timestamps (`% 4 == 3`) is not used in the report; the report only says the
  test uses such a timestamp.

## Rubric score
Rubric score: 8.75/10
- 1 Title 1.5/1.5 (14 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps + arithmetic 1/1; 5 Impact 1.5/1.5;
  6 Severity 1/1; 7 Diff 0.25/0.5 (untested); 8 Prose 0.5/1 (594 words, at the cap); 9 Objection 0/0.5 (the gas
  objection is acknowledged in Impact but not answered there).
- Total 8.75.

G1: yes (asserts no time passed, index unchanged, rate and borrow rate down >20%, lender loss equal to the logged amount)
G2: yes (all numbers from the logs, the test or the code; 23.04% shown as a ratio of two logged amounts)
G3: yes (Medium; gas cost and the single-transaction limit are stated)
G4: yes (known issues, out-of-scope, Nethermind, V12 and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (renamed tests, contract and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation uses existing names (`s_marketState.marketEpoch()`, `updateRateAtTarget`, `endRateAtTarget`): yes; untested
