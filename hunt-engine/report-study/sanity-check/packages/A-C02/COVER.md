# Cover note: A-C02 (Sherlock 2025-07-cap, Medium)

**What it is.** `realizeRestakerInterest()` floors the restaker interest accrued since the last call and resets the timer, so a remainder is dropped on every call. Anyone (in practice the agent, whose debt grows less) can call it every block; at a 100 USDC debt the test shows restakers lose more than 0.01% of their yield, and the code's constants put it near half.

**Why it is valid under the rules.** README severity (rules file section 1): "Any yield or fees losses >0.01% are considered Medium. Hence, if the issue leads to a 50% loss of yield or fees, then it's still Medium severity." The test asserts `(once - poked) * 10000 > once`, i.e. the >0.01% line. README checks: the caller is not an admin; the known issue "the interest rate can differ when realizeRestakerInterest is called by adding to the vault debt" is about the fixed-vs-variable rate, not rounding, so it does not cover this. `realizeRestakerInterest` is named in the README's focus list.

**What a judge may push back on.** (JUDGE-REASONS.md does not exist yet; from rules file and README.)
1. "Dust / economically irrational: the caller pays gas every 12 s to shave a few units." Our answer: the README's Medium bar is a percentage of yield (>0.01%), not an absolute amount, and the agent is the one who profits. Strength: weak-medium. At 1,000 USDC the loss is 0.33% by our arithmetic and shrinks further with size; a judge may call it Low/rounding (Sherlock often treats per-call rounding with gas cost above gain as invalid).
2. "Rounding of a view value." Our answer: the floored value is minted as debt and paid out in the same state-changing call (`BorrowLogic.sol:216-218`), so rule II.13 (view values) does not apply. Strength: strong.
- Duplicate risk: medium; per-call rounding in interest realization is a common report shape.

**Eligibility notes.** In scope: `BorrowLogic.sol`, `ViewLogic.sol`, `Lender.sol`. The test uses the repo's own `MockNetworkMiddleware` (no-op `distributeRewards`, so the USDC stays in the mock and is counted there); the real middleware would forward it to Symbiotic staker rewards. The restaker rate (`0.0501e27`) is the test deployment's value, not a production value.
Left out of the claim because the test output was not available: the exact figures "300 vs 571 (-47%)" and "5700 vs 5719 (-0.33%)". The report gives them only as worked arithmetic from code constants (shown), and the replay log holds no output. Re-run with `-vv` and paste the logged pair before sending.

**Rubric score: 8.75 / 10** (prose 385 words). Missed: item 3 half (no replayed output lines), item 9 half (the gas/dust objection is stated in Impact, not answered). **Gates:** G1 yes (assertions show the yield loss >0.01%), G2 yes (all numbers from test or code, derived ones show arithmetic), G3 yes (Medium; cannot be High per README), G4 yes.
