# What a winning report looks like (Code4rena and Sherlock, 2023-2025)

TSK, 9 Dec 2026: "look at how ACTUAL winning reports are submitted and mimic these." This file is the result, in plain
English. Every rule cites a measurement in `report-study/` (`STUDY.md` has the method, `results.json` the numbers).
Mimic the **structure and rigour**; never copy sentences (writer prompt `prompts/08-write-report.md`, rule 3).

## What was measured (sample sizes)
- **Winners** (the report chosen for a High/Medium): 300 = 150 Code4rena + 150 Sherlock, 27 contests on Code4rena and 28 on
  Sherlock, ended 2023-01 to 2025-11; 210 Medium, 90 High; 261 Solidity, 39 Rust or mixed. Checks on all 1,097 winners found.
- **Same bug, not selected**: 176 valid duplicates of 100 Sherlock bugs (paired with their winner); check on all 195
  Sherlock bug families that had a winner and at least one duplicate.
- **Lost**: 150 Sherlock submissions: 100 judged invalid (filed as Medium 69, High 31) and 50 filed as High but paid as Medium.
- **Titles of every Code4rena H/M submission** in 21 contests (2023-2024): 14,345 titles with their outcome (488 selected,
  3,732 credited duplicates, 10,125 not credited as H/M).
- **Judge reasoning**: 3,127 comments (judges, sponsors, escalations) on the published findings; 679 by judges; 140
  Sherlock escalations with their outcome. See `JUDGE-REASONS.md`.

What could NOT be measured, said plainly: the text of Code4rena duplicates and of Code4rena invalid submissions, and the
judges' comments on invalid submissions on either platform, are only on GitHub issue pages, which this environment cannot
read (git reads only). So "winner vs lost" is measured on Sherlock only, and Code4rena winners are measured in their
**published** form, which Code4rena staff sometimes edit. 2025 is thin (44 of 300 winners): most 2025 judging repos are private.

## The rules

**R1. Title = where + what goes wrong + who is hurt. 8-16 words. No hedging.**
- Same bug, winner vs its own duplicate: the winner's title states a mechanism and an effect in 43 families, the duplicate's
  in 17 (all 195 families, p=0.001; the 100-pair sample shows 22 vs 8, p=0.016, not significant after correcting for the
  50 features tested).
- Code4rena, 14,345 titles: credited titles more often carry a causal link (55-59% vs 43%), an impact word (47-51% vs 38%),
  a named actor (33% vs 22%), and less often a hedge (7% vs 11%); all p<1e-8. Selected vs credited duplicate: the
  selected title more often names the function in code form (61% vs 54%, p=0.004). Median length 11 words vs 10.
- Shape seen in winners (paraphrased, never copy): "<function> <does X wrong>, so <party> <loses/cannot Y>". Example pair,
  same bug (Sherlock 2023-06 Symmetrical): winner "Liquidators will not be incentivized to liquidate certain PartyB
  accounts due to the lack of incentives" ([#234](https://github.com/sherlock-audit/2023-06-symmetrical-judging/issues/234))
  vs duplicate "Liquidator should always be rewarded for liquidations"
  ([#55](https://github.com/sherlock-audit/2023-06-symmetrical-judging/issues/55)): the second states a wish, not a fault.

**R2. Point at the root cause: file:line link and the quoted lines, faulty line marked.**
- Almost every Sherlock report links file:line (96-100% in every group; it is the template), so the link alone wins nothing.
- What differs is how much of the code is shown: winners quote more code than their own duplicates in 114 of 181
  families with a difference (p=0.0006) and more line-anchored links in 93 vs 58 (p=0.006). Median quoted code lines:
  winners 26, same-bug duplicates 14.5, invalid 11.
- Marking the faulty line (`// <-`, `@audit`, `@>`) is used by 10-23% of every group, invalid included: harmless, not decisive.

**R3. A runnable test that asserts the impact, with the exact command.** The strongest writing signal found.
- Same bug: the winner has a coded test its duplicates mostly lack in 31 families, the reverse in 10 (p=0.0015). In the 76
  families where some reports had a test and some did not, the winner had one 42 times; chance alone gives 27.
- Winners 17-24% (Sherlock), 42-47% (Code4rena) vs invalid 6%. Rising with time: Sherlock winners 9% (2023), 31% (2024);
  Code4rena 30% (2023), 48% (2024).
- Still, about two thirds of Sherlock winners (60-67%) and 38% of Code4rena winners carry no runnable test, numbered steps or worked numbers:
  a clear root cause can win without one. We always have a replayed test, so we always include it.

**R4. Walk through it: numbered steps that mirror the test, or a small worked calculation.**
- Worked arithmetic ("x * y = z" with the test's numbers): winner-only 10 families vs 1 (p=0.012); 2-9% of winners,
  0% of invalid in the sample.
- Numbered steps alone do not separate winners from duplicates (22 vs 21 families). Use them to make the test readable.

**R5. Impact: name who loses, what, how much, and under which conditions.**
- The affected party is named in the Impact section in 58% of Sherlock winners vs 38% of invalid (p=0.0035), and the
  winner names it where its duplicate does not 25 times vs 13 (p=0.07, not significant).
- Numbers in the Impact section itself are rare even among winners (4%); numbers anywhere in the report: 25% of Sherlock
  winners vs 16% of invalid (not significant). Rule for us: put the test's number in Impact, because we have it; never a
  number we do not have.
- The 2025 Sherlock template asks for internal and external pre-conditions; winners that use it fill both.

**R6. Severity: one or two sentences against the platform's own wording; no more.**
- Only 7% of Sherlock and 14% of Code4rena winners argue severity at all; citing the rules by name: about 1%. Within the
  same bug, arguing it is slightly more common in the winner (17 vs 5 families, p=0.017).
- Over-claiming is the commonest way to lose value: of submissions filed as High, Sherlock paid 18% as Medium and found
  55% invalid (n=1,844); Code4rena credited 14% as Medium and did not credit 59% as H/M (n=5,364). Code4rena also
  upgraded 568 Medium filings to High. Claim the level the test proves; let the judge upgrade.
- Reports filed High and paid Medium look like winners on every writing feature (test 26%, steps 38%): downgrades are
  decided by impact and likelihood facts, not by writing. Writing cannot rescue an over-claim.

**R7. Mitigation: a concrete diff.** Winner has a diff its duplicates lack 38 vs 17 families (p=0.0065). A section that
only says "consider adding a check" is as common among invalid (16%) as among winners (14%).

**R8. Length and tone: 250-600 words of prose, plain, no padding.**
- Median prose words (code excluded): Sherlock High 346, Medium 292; Code4rena High 386, Medium 307. Invalid: 182.
  Same bug: the winner is longer than its duplicates' median in 120 families vs 74 (p=0.001); in the 100-pair sample
  59 vs 40 (p=0.07, not significant). Longer only because it shows more (code, test, numbers); length on its own is not
  the cause.
- Hedge words per 1000: winners 0 (median), invalid 2.3 (p=0.05, not significant after correction). Intensifiers and
  first-person are not different between groups. Write flat, sure statements that the test supports.

**R9. Pre-empt the one likely objection in one line, only when it applies.** Real judges uphold valid findings against
"known issue", "admin is trusted", "user error" and "only dust" arguments far more often than our gate judges do
(`JUDGE-REASONS.md`). If the README's known-issue list, trusted roles or scope touches the claim, one sentence in the
report (or the cover note) says why it does not cover it. No rule-lawyering paragraphs (R6).

**R10. Selection among duplicates is partly luck. Do not over-invest.**
- Sherlock: the selected report is the lowest-numbered (earliest-filed, if numbers follow filing order) in 60 of 195
  families; chance gives 51. It is the longest in 76 of 195; chance gives 51. In 34 of the 76 mixed families the winner
  had no test while a duplicate did.
- Code4rena: the selected report has the lowest issue number in 91 of 347 families; chance gives 77.
- So: writing (R1, R3, R7) raises the odds of selection modestly; it decides nothing. On Sherlock, selection does not
  change the pay of a valid duplicate; on Code4rena it adds a bonus share. Validity and severity matter far more.

## Per platform and severity, in one paragraph each
- **Sherlock, Medium.** Title per R1. Template order (2025): Summary, Root Cause, Internal Pre-conditions, External
  Pre-conditions, Attack Path, Impact, PoC, Mitigation (older contests: Summary, Vulnerability Detail, Impact, Code
  Snippet, Tool used, Recommendation; 101 of 150 sampled winners). About 300 words. The test or a worked calculation, the
  affected party and the condition. State plainly if the loss is bounded (Sherlock pays Medium for constrained losses).
- **Sherlock, High.** Same order, about 350 words; the test shows a direct loss without extensive conditions. If any
  condition is needed, say it, and expect Medium (327 of 822 claimed-High that were valid were paid Medium).
- **Code4rena, Medium.** Published order: (Impact or Finding description), Proof of Concept, Recommended mitigation
  steps. About 300 words. 42% of winners have a coded test; the rest explain with code quotes and steps.
- **Code4rena, High.** About 390 words; 47% coded test. Direct theft or loss shown by the test, not argued.

## What winners leave out
- No protocol background, no "Tool used: Manual Review" value (it is template filler: 79% of Sherlock winners, 86% of
  invalid), no long severity essays, no hedged titles, no stacked "potential" impacts the test does not show, no second bug.
- They do not quantify more than they can show: impact numbers are rare and always tied to a scenario.

## Where a difference is NOT significant (do not build rules on these)
Numbered steps alone; the Impact section's length; the "who loses" difference within the same bug (p=0.07); hedges and
intensifiers within the same bug; first-person writing; marking the faulty line; length within the 100-pair sample.
Every within-sample paired test fails the Holm correction for 50 features (best: coded test, p=0.004, corrected 0.22);
the strong results above are those that replicate on all 195 families. Template features (Root Cause, Pre-conditions
sections) differ between groups only because of the contest year, and are not used as evidence.
