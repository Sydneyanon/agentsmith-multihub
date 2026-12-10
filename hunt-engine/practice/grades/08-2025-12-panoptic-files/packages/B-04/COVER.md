PRACTICE: never sent.

# Cover note: self-settle uses the burn formula for grossPremiumLast

## What it is
A seller's self-settle (`dispatch` with the unchanged size) keeps the position open but updates the chunk's
`s_grossPremiumLast` as if the position's liquidity left, which inflates the chunk's owed premium. In the test, bob's one
self-settle halves alice's available premium and she receives 3,600,035,248,057,433,481 less when she closes.

## Why it is valid under the rules
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9). **Lowered from the claim's High**: the test shows lost premium (yield) for
  another seller, not loss of principal, and it does not show where the missing premium goes or whether it is ever
  recoverable. A judge may upgrade; C4 does not allow upgrading from QA, but Medium to High is allowed.
- Known issue checked, README line 81: "It's possible to leverage the rounding direction to artificially inflate the
  total gross premium and significantly decrease the rate of premium option sellers earn/are able to withdraw ... (only
  significant for very-low-decimal pools, since this must be done one token at a time)". Same symptom, different root
  cause: rounding vs. a wrong formula, one call vs. many, 18-decimal tokens here. The report says this in one line.
- V12 list: no premium-settlement entry. Nethermind notes: interest and delegate items only.

## What a judge may push back on
1. "Known issue (README line 81)." Answer above; strength medium: the symptom wording is close, and a judge reading
   quickly may group it. The root cause and conditions differ.
2. "Not a loss: the premium is still in `s_settledTokens` and other sellers get it later." Answer: alice has already
   closed and her realized balance is lower by the asserted amount; the test does not follow the leftover, so the report
   avoids saying where it goes. Medium.
- Duplicate risk: moderate; any warden studying the new keep-open branch (`msg.sender == owner`) may find it. Not a
  duplicate of another package in this run.

## Eligibility notes
- Scope: `PanopticPool.sol` is in scope.
- Trusted roles: none; bob is an ordinary seller.
- Mocks: solmate `MockERC20` for the two pool tokens (funded by `mint`); Uniswap v4-core `PoolSwapTest` and
  `PoolModifyLiquidityTest` routers for swaps and base liquidity. Disclosed in the report. Premium code unmodified.
- The claim's `test_file` path (`test/review/B/PremiumB.t.sol`) matches the replay.

## Rubric score
Rubric score: 8.75/10
- 1 Title 1.5/1.5 (14 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps 1/1; 5 Impact 1.5/1.5;
  6 Severity 1/1; 7 Diff 0.25/0.5 (untested, may need stack work); 8 Prose 0.5/1 (598 words, at the cap);
  9 Objection 0.5/0.5 (known-issue line pre-empted in one sentence).
- Total 8.75.

G1: yes (asserts alice's realized loss equals the drop in her available premium, half of it, and her pre-close balance is unchanged)
G2: yes (all numbers from the logs, the test or the code)
G3: yes (Medium, lowered from the claimed High; the facts support lost yield, not principal)
G4: yes (known issues incl. line 81, out-of-scope, Nethermind, V12 and trusted roles read; line 81 discussed above)

## Pre-send checks
- Replay output pasted verbatim (renamed tests, contract and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation uses existing names (`commitLongSettledAndKeepOpen`, `_premiumAccumulatorsByLeg`, `positionLiquidity`): yes; untested
