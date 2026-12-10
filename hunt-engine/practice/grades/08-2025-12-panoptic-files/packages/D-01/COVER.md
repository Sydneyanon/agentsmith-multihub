PRACTICE: never sent.

# Cover note: interest evasion by holding no shares in the borrowed tracker

## What it is
A seller who withdraws his shares from the borrowed token's tracker (collateral in the other tracker keeps him solvent)
pays no interest: accrual burns his zero balance and closing zeroes his net borrows. The test shows 807,135,998,928,956,750
wei owed and 1 wei paid over 180 days, and the last of two 50e18 LPs getting back 401,294,523,327,055,972 wei less than
he deposited.

## Why it is valid under the rules
- Severity line: Code4rena High, "Assets can be stolen/lost/compromised directly (or indirectly if there is a valid
  attack path that does not have hand-wavy hypotheticals)" (Code4rena severity categorization, linked from README line 9).
  The test asserts the LP's principal loss and the borrower's unpaid interest; the only action is an ordinary withdrawal
  allowed while solvent.
- README Interest Accrual invariants and line 194 (PLPs receive "interest payments" from borrowers).
- Known issues: none covers interest evasion. Nethermind note 1 ("In the regular penalty case, the index is not
  updated") and the V12 entry "Insolvency branch in _accrueInterest leaves per-user borrow index stale, causing repeated
  interest charging" touch the same branch but describe overcharging an insolvent user; here a solvent user is never
  charged and the debt vanishes on close. Different effect and fix (close path), but this is the main grouping risk.

## What a judge may push back on
1. "Same as the V12 / Nethermind stale-index item, so out of scope." Answer above; strength medium. The report could
   carry one line on it, but it is already near the length cap; consider swapping the two-LP paragraph for that line.
2. "Small: 0.80% of a deposit over 180 days." Answer: it is all the interest of the position, free borrowing for any
   seller, and the loss lands on LP principal; size scales with borrow size and time. Medium-strong.
- Downgrade risk to Medium on likelihood is low (no precondition) but present if the judge sees it as yield, not principal.
- Duplicate risk: A-03 (phantom interest from long legs) shares the end state (interest stuck in `totalAssets`) but has a
  different root cause; not a duplicate. The replayed file's `C01` prefix is unrelated to package C-01.

## Eligibility notes
- Scope: `CollateralTracker.sol` in scope.
- Trusted roles: none; alice and the LPs are ordinary users.
- Mocks: solmate `MockERC20` pool tokens (funded by `mint`); v4-core `PoolModifyLiquidityTest`. Disclosed in the report.

## Rubric score
Rubric score: 8.75/10
- 1 Title 1.5/1.5 (16 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps 1/1; 5 Impact 1.5/1.5; 6 Severity 1/1;
  7 Diff 0.25/0.5 (untested; uses the stored index); 8 Prose 0.5/1 (about 550 words, dense numbers); 9 Objection 0/0.5.
- Total 8.75.

G1: yes (asserts unpaid interest == owed - paid, LP shortfall == that, last LP below deposit by an exact amount)
G2: yes (all numbers from the logs, the test or the code)
G3: yes (High: direct principal loss with no precondition; kept at the claim's level)
G4: yes (known issues, Nethermind notes, V12 list, out-of-scope and trusted roles read; the overlap is discussed above)

## Pre-send checks
- Replay output pasted verbatim (renamed tests, contract and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation uses existing names (`_getUserInterest`, `s_interestState`, `s_marketState.borrowIndex()`,
  `Errors.NotEnoughTokens`, `isCreation`, `_optionOwner`): yes; untested
