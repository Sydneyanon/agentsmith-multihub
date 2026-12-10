PRACTICE: never sent.

# Cover note: interest accrued on gross shorts, collected on net borrows

## What it is
The tracker books interest on `s_assetsInAMM` (all short notional) but charges each account on shorts minus longs, so
with any long leg the booked interest exceeds what can be collected and stays in `totalAssets()`. The test leaves
4,017,841,740,941,514 wei of unowed interest after 30 days and the last LP's `maxWithdraw` 3,930,330,425,826,034 wei
below his shares' price.

## Why it is valid under the rules
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9).
- README line 194: PLPs "receive commission fees ... as well as interest payments" from borrowers; the booked interest
  here is never paid by anyone.
- Known issues read (README 56-97): the share-supply item (93) needs a huge share supply, not the case here; the
  premium items are about premia, not interest. Nethermind pre-contest notes (103-127): items 1-4 cover the interest
  penalty, `_getMargin` masking and delegate/revoke orphan shares, not gross vs net accrual. V12 entry "Insolvency
  branch in _accrueInterest leaves per-user borrow index stale" is a different root cause (stale user index on
  insolvency); this claim needs no insolvent account.

## What a judge may push back on
1. "Impact too small": the replayed shortfall is 3.93e15 wei on a 1,000 ether LP position (the log's
   3,930,330,425,826 wei per 1e18 deposited) over 30 days. Answer: it scales with long notional x rate x time and
   accumulates with no way to clear it; the bar for Medium is value leak, not a minimum. Medium-weak: a judge may call it Low.
2. "Design: interest is meant to be charged on gross shorts" or "the longs' interest is netted on purpose". Answer:
   then the per-user charge should also be gross; the two sides disagree, and the extra booking is unbacked. Medium.
- Duplicate risk: moderate; package D-01 (seller without shares in the borrowed tracker pays no interest, the unpaid
  interest stays in totalAssets) has a similar symptom but a different root cause (missing payment source vs. gross
  vs net base). Not a duplicate of any other package in this run.

## Eligibility notes
- Scope: `CollateralTracker.sol` is in scope.
- Trusted roles: none; only normal `dispatch` users and a public `accrueInterest` poke.
- Mocks: pool tokens are `ERC20S` (repo test ERC20, funded by `mint`); liquidity via repo `V4RouterSimple`. Disclosed
  in the report; interest logic unmodified.
- Wording kept to what the test shows: "cannot take out what the shares are priced at", not a deposit-level loss; the
  test does not show what happens when new depositors arrive.

## Rubric score
Rubric score: 8.75/10
- 1 Title 1.5/1.5 (15 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps 1/1; 5 Impact 1.5/1.5;
  6 Severity 1/1; 7 Diff 0.25/0.5 (untested sketch); 8 Prose 0.5/1 (585 words, near the cap); 9 Objection 0/0.5.
- Total 8.75.

G1: yes (asserts unowed interest > 1e14 in totalAssets, claims > deposited, last LP maxWithdraw < share value)
G2: yes (all numbers from the logs, the test or the code)
G3: yes (Medium claimed; the per-position size is small and is stated in the report)
G4: yes (known issues, Nethermind list, V12 list, out-of-scope and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (renamed test and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation uses existing names (`s_interestState`, `leftSlot`, `addToLeftSlot`, `mulDivWadRoundingUp`,
  `rawInterest`) plus one new storage variable it declares: yes; untested
