PRACTICE: never sent.

# Cover note: FOK sub-lot dust revert breaks GTERouter routes into CLOB sells

## What it is
A base-denominated FILL_OR_KILL fill on a market with `lotSizeInBase` above 1 reverts with `FOKOrderNotFilled` when only the sub-lot remainder is unfilled (CLOB.sol:440, :469), although the book has depth. `GTERouter` always uses FILL_OR_KILL with the previous hop's raw output (GTERouter.sol:308-311), so routes that sell into a CLOB after a CLOB buy or UniV2 hop revert; the tests show both, plus a control with lot size 1 that succeeds.

## Why it is valid under the rules
- Severity rests on Code4rena's Medium line (rules file, section 2, written from memory, not fetched): "Assets not at direct risk, but the function of the protocol or its availability could be impacted". The router's multi-hop route is a core in-scope flow (`contracts/router/GTERouter.sol` is in `scope.txt`).
- README, Publicly Known Issues, "CLOB Fill Rounding": "FOK fill orders *should* not revert if only the amount rounded off is left unfilled, and the user is not charged for the dust. How we state we handle it may have valid issues to target in case any severe loss or otherwise unintended consequence can be demonstrated." The test shows the code does the opposite of the stated handling, and the router breakage is the unintended consequence.
- Trusted roles checked: the attack/trigger is any ordinary user calling `postFillOrder` or `executeRoute`. Lot size is set by `MARKET_CREATOR` at `createMarket`, acting normally; no trusted role acts wrongly.

## What a judge may push back on
1. Known issue: the rounding sits under "Publicly Known Issues", which the README says is ineligible. Answer: the same paragraph states FOK should not revert in this case and invites issues where the stated handling has unintended consequences; we show the handling is not implemented and that the router is broken by it. Strength: medium. This is the main validity risk; a judge may rule the whole topic known and put it in QA.
2. Impact too small / QA: no funds lost, only reverts. Answer: denial of a core flow (router into CLOB sell on any lot-sized market) is Medium by the rules; users can still trade directly with IOC (the test shows IOC fills 1 base), which a judge may cite to downgrade. Strength: medium.
- Duplicate risk: high. The FOK-vs-lot-size revert is easy to spot from the README hint; expect many duplicates grouped under the same root cause (CLOB.sol:469 check).

## Eligibility notes
- Scope: `CLOB.sol` and `GTERouter.sol` are both in `scope.txt`.
- Known issues: "CLOB Fill Rounding" touches this topic (see pushback 1); "Transient Transaction Limit Error in Amendments" does not apply. The 4naly3er report and prior audits were not opened by the writer.
- Trusted roles: none needs to act beyond normal market creation.
- Mocks: the UniV2 case uses the repository's own `MockUniV2Router` (returns 1.5x input). Disclosed in the report with the real behaviour (unrounded wei output, passed on at GTERouter.sol:348). The CLOB-only test and the CLOB buy-then-sell route use no mock. `RouterTestBase` also `vm.mockCall`s the UniV2 factory `createPair` and pair `skim` (launchpad setup), which these tests do not use.
- The quote-denominated FOK path has a different matched-amount rule (CLOB.sol:827); the report claims and fixes only the base-denominated path the tests show. The fix is untested.
- The PoC output pasted is from the writer's re-run of the renamed tests (the original `PROOF.md` lines carry the internal names; gas differs by a few units). The run folder `test/review/W/` appears in the output's file paths.

## Rubric score
Rubric score: 9.5/10
Missed: item 5 half (impact names the party, the reverts and the preconditions with test numbers, but there is no loss amount and no test of how long the denial lasts or of a workaround through the router). All other items full: title 12 words with mechanism and effect; root cause quoted with marks; test, command and output; numbered steps with arithmetic (1.005 - 1 = 0.005; 1.234567 * 1.5 = 1.8518505); severity in one sentence; diff marked untested; prose about 570 words; known-issue objection pre-empted in one sentence.

G1: yes
G2: yes
G3: yes
G4: yes

G3 note: Medium is the claim's own level and the lowest H/M level; QA is the alternative if the judge treats the topic as known. G4 note: see pushback 1.

## Pre-send checks
- Replay output pasted verbatim: yes (re-run of the renamed tests, pasted unedited; `No files changed, compilation skipped` matches PROOF.md exactly).
- No internal test name, claim id or reviewer letter in REPORT.md: yes (the scratch folder `test/review/W/` appears only inside the pasted output paths).
- Every mock named with the real behaviour it imitates: yes (`MockUniV2Router`, in the PoC box).
- Prose reads as one person explaining, no empty boxes or placeholders: yes.
- Mitigation diff uses only names that exist in the code: yes (`args.amountIsBase`, `ds.settings().lotSizeInBase`, `newOrder.amount`, `FOKOrderNotFilled`; all used in CLOB.sol). Not compiled.
