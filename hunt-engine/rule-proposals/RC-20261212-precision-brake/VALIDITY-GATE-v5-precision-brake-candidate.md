# The validity gate: a replaying test is not a valid bug

**Status: proposed, fitted on past data only. Not promoted** (see "Promotion" at the end).

## Why
TSK, 9 Dec 2026: "we need to be certain of bugs not invalid entries." In practice run 6 (Sherlock, 2025-07-cap) every one
of the 34 judge's-call claims had a test that replayed, and only 8 matched a judged bug. The drop rule (`DROP-RULE.md`)
stops reviewers from arguing real bugs away; it says nothing about whether a proven behaviour is a payable bug. On
Sherlock a low valid ratio costs money, so a claim that is real-but-invalid is not free. The gate sits **after the proof
and before anything is shown to TSK as submittable**. A claim that fails the gate is not deleted: it is shown to TSK as
"proven, did not pass the gate", never as submittable.

## Where it sits
    seen list -> test replays (DROP-RULE) -> claim (sure / judge's call) -> VALIDITY GATE -> "submittable" list for TSK
                                                                          \-> "proven, failed gate: check N" list

## The checks
Every answer is evidence (a quoted line, a test assertion, a file:line), never an opinion. A check with no evidence is a FAIL.

### 1. Impact is measured in the test
- The test asserts (assertEq / assertLt / assertGt / expectRevert on a victim's call) a concrete **loss, lock or denial
  for a party other than the attacker**, and the asserted number is the amount (tokens, % of yield, time locked).
  A loss that appears only in the claim text or a console log, not in an assertion, does not count.
- The amount clears the platform's own severity bar, **quoted**. Use the contest README's severity definitions first,
  then the platform's published judging rules. For Sherlock 2025-07-cap the bar is the README's:
  > "Medium severity: Causes a loss of funds but requires certain external conditions or specific states, or a loss is
  > highly constrained. The loss must be relevant to the affected party. Breaks core contract functionality, rendering
  > the contract useless or leading to loss of funds that's relevant to the affected party. Any yield or fees losses
  > >0.01% are considered Medium."
  For a denial (DoS), the denial must break core functionality or cause a loss relevant to the affected party; Sherlock
  criterion II.8 ("minor user experience issues ... temporarily inaccessible funds recoverable by the admin, are not
  valid") is quoted and checked.
- FAIL if: no asserted victim amount; the only loser is the attacker; the amount is below the quoted bar; the impact is
  a wrong view value or event not used in a state-changing path (II.2, II.13).

### 2. Reachable
- The attacker in the test is an untrusted account (a fresh address or a role the README calls untrusted). If the test
  needs a trusted role to act, the README must say that role is restricted in that way (Sherlock I.3, II.5).
- The starting state is reached from deployment through public calls only (list the calls). `vm.store`, `deal` of a
  protocol balance, `vm.etch`, or a mock that returns a value is a FAIL unless the real dependency can reach the same
  state: name the real dependency's file and line that shows it.
- Parameters (fees, ratios, decimals, time) are inside bounds the code or README allows (quote the bound).
  Tokens with 6 to 18 decimals are normal (II.19).

### 3. Not intended
Checked against: the contest README (Q&A, trust assumptions, "known issues", design choices), code comments / NatSpec
at the lines involved, and any prior audit report present in the repository. Quote each place checked and what it says.
FAIL if the behaviour is listed as known or acceptable, or the code/README states it as the design (II.15, II.22).
An unavailable source (for example an audit PDF that cannot be fetched) is named as "not checked", not assumed clean.

### 4. Not a duplicate of our own claims
Same root cause = one claim (Sherlock III: "if the reported issues have the same root cause ... even in different
contract, they may be considered to have the same root cause"). Name the other claim and the shared line of code.
Keep the claim with the strongest proof; the others are merged into it, not submitted. Merging never removes a bug:
the kept claim carries it.

### 5. Survives a hostile judge
Two independent reviewers, **one Opus and one Fable (model passed explicitly)**, each play the platform's judge with the
judging rules pasted in full (`validity-gate/rules/<platform>-<contest>.md`) and try to invalidate the claim. Each
returns VALID / INVALID / CANNOT TELL, the severity, the rule number relied on and the code line relied on.
Pass = **both say VALID** (primary rule, fixed before the first measurement). Also reported, not used for the
decision: "neither says INVALID".

### Gate decision
A claim is **submittable** only if it passes checks 1, 2, 3 and 5 and is the kept claim of its root cause under check 4.

## Blindness (how the gate is applied and measured)
- The reviewers who apply the gate see only: the claim text, its test, the replay log, the code, the contest README and
  the judging rules. Never the grade, judged findings, matched/unmatched labels, `practice/grades/`, or the contest's
  findings or judging repository. No internet. Each reviewer lists every file it opened; the orchestrator checks the list.
- The reviewers' verdicts are written to a file and **committed and pushed before** the orchestrator compares them with
  the labels (the seal). The comparison is a separate commit.

## Measuring it on past runs (what is reported)
Per check and for the gate as a whole: unmatched claims removed (good), matched claims wrongly removed (bad), the
surviving set's precision, and payout kept vs lost (payout figures from the grade files). An unmatched claim is counted
invalid for payout, but cases that look like a valid Low or a bug the judges missed are noted.

## Promotion
A fit on past data proves nothing on its own: the checks were written knowing what went wrong in run 6. The gate is
promoted only if, on **one fresh Solidity and one fresh Rust practice contest** run after this commit, applied blind and
sealed before grading:
1. the surviving (submittable) set has precision of at least 0.75 by claim, and
2. it keeps at least 80% of the estimated payout of the matched claims (no High lost), and
3. every removed claim names the check and the evidence that removed it.
If either contest fails 1 or 2, the gate stays a report column ("gate verdict") and decides nothing.

## Results
See `validity-gate/practice-6/` (sealed verdicts, then the comparison) and the section appended below after measuring.

## Result on practice 6 (2025-07-cap, Sherlock), 9 Dec 2026: fitted on past data, proves nothing on its own
Files: `validity-gate/labelled-claims-inventory.json` (what was found), `validity-gate/practice-6/verdicts/` (sealed, commit
9155b70, before any comparison), `comparison.json` (pre-registered script `compare.py`), `posthoc.json` (variants picked
after seeing the labels).

**Labelled claims found: 82 with a per-claim grade** (practice 6: 36; Solidity runs 1-5: 22; Rust runs 1-3: 24) plus 18
Coded Estate judge's-call claims graded only in aggregate. **Only practice 6's 36 could be gated**: no other run kept the
claim text, the proof test and the code. The gate needs evidence, and a one-line summary is not evidence.

Practice 6: 36 claims, 10 matched a judged bug (8 distinct Mediums), 26 unmatched. All matched payout: $13,114.

| Check (alone) | Unmatched removed (good) | Matched removed (bad) | Judged bugs lost | Surviving precision | Payout kept |
|---|---|---|---|---|---|
| 1 impact measured | 22 / 26 | 7 / 10 | 5 | 3/7 = 0.43 | $3,404 |
| 2 reachable | 11 / 26 | 5 / 10 | 3 | 5/20 = 0.25 | $7,436 |
| 3 not intended | 10 / 26 | 2 / 10 | 0 | 8/24 = 0.33 | $13,114 |
| 4 not a duplicate | 2 / 26 | 1 / 10 (A-C06; its bug kept via D-03) | 0 | 9/33 = 0.27 | $13,114 |
| 5 both judges VALID | 26 / 26 | 9 / 10 | 7 | 1/1 = 1.00 | $837 |
| **Gate as pre-registered (1-5)** | **26 / 26** | **9 / 10** | **7 of 8** | **1/1 = 1.00** | **$837 of $13,114** |

**Verdict: the gate as written makes the surviving set safe and useless.** It removed every invalid claim but also 9 of
the 10 valid ones; only A-C01 (M-03) survives. Checks 1 and 2 are wrong as written: Sherlock paid for denials with no
asserted amount (C-01 liquidation window, M-01), for a rate rounding with no asserted balance loss (A-C03, M-02), and for
an admin pause blocking repay (D-01, M-04), which a literal reading of Sherlock II.5.2 calls invalid. The Opus hostile
judge applied the written rules literally and said INVALID on 7 of the 10 matched claims; the judges did not.

No unmatched claim was rated VALID by either judge, so there is no sign here of a valid bug the judges missed. A-C02
(restaker-interest flooring) and D-06 passed checks 1-4 and may be valid Lows; counted invalid for payout.

**Post-hoc (picked after seeing the labels; a hypothesis, not a result):** the Fable hostile judge alone kept 6 claims,
all 6 matched (A-C01, A-C03, A-C04, A-C09, C-01, D-03), 6 of 8 judged bugs, **$11,641 of $13,114 (89%) at precision
1.00**. Lost: M-04 (admin pause) and M-10 (we rated it Low). Two strong reasons to distrust this: it is one contest of
36 claims, and the contest ended July 2025, before the model's training cutoff, so the Fable judge may have recalled the
real judging despite being told not to. The same caution applies to every number in this section.

**Changes for the next trial (version 2 of the gate, not yet tested):** check 1 and check 2 become evidence fields
shown to TSK, not removal reasons; a claim is removed only by check 3 (quoted known issue / stated design), check 4
(merged into its root cause) and check 5, where check 5 passes if **either** independent judge says VALID with a rule
and a code line. On practice 6 that combination keeps 5 claims, precision 1.00, $9,584.

**Promotion condition (unchanged, and not met):** the gate must hold on one fresh Solidity and one fresh Rust practice
contest, applied blind and sealed before grading: surviving precision at least 0.75 by claim and at least 80% of the
matched payout kept, no High lost. Prefer contests that ended after the model's training cutoff, so the judges cannot
remember the answers. Until then the gate is a column in the report ("gate verdict"), and TSK still picks.

## Result on Rust practice 4 (Code4rena 2024-11-mantra-dex, CosmWasm), 9 Dec 2026: v2 did NOT meet its promotion condition
Files: `validity-gate/practice-r4/` (PLAN and `compare.py` committed before any claim, commit 37b459c; verdicts and survivors
sealed in 80f1b3d before the report was fetched; `comparison.json` from the pre-registered script), grade
`practice/grades/rust-04-mantra-dex.json`. **Memory risk high**: no Rust contest that ended after 2026-07-01 had public code
and results, so the latest eligible one was used; it ended Jan 2025, before the model's cutoff (`rust-track/runs/mantra-dex/SELECTION.json`).
The judging rules pasted to reviewers include C4's severity text from memory, labelled so (docs.code4rena.com is blocked here).

31 judged H/M (12 High, 19 Medium), HM pool $47,800, C4 formula. 33 claims (7 sure, 26 judge's call), 17 matched, 16 judged bugs (11 Highs).

| Set | Claims | Matched | Precision | Judged bugs (Highs) | Est. payout |
|---|---|---|---|---|---|
| All claims | 33 | 17 | 0.52 | 16 (11) | $7,176 |
| Sure tier | 7 | 7 | 1.00 | 6 (5) | $2,371 |
| Gate v1 survivors | 8 | 7 | 0.88 | 7 (6) | $3,401 |
| **Gate v2 survivors** | **14** | **12** | **0.86** | **12 (8)** | **$5,582 (78%)** |
| Opus judge alone | 9 | 8 | 0.89 | 7 (6) | $3,401 |
| Fable judge alone | 15 | 13 | 0.87 | 12 (8) | $5,582 |

v2 promotion condition: precision 0.86 >= 0.75 held; payout kept 77.8% < 80% FAILED; Highs lost H-03 (A-16), H-04 (C-11),
H-11 (A-05) FAILED. All three were removed by check 5 (both judges INVALID: "first depositor's own mistake / known
front-run", "no gas measured, wall time only", "curve is self-consistent, no loss shown"), i.e. claims whose proof did not
show the loss the judged write-up showed. Unmatched survivors: A-13 (emergency unlock Decimal overflow above ~3.4e20 LP
units; both judges VALID Medium) and A-15 (belief_price overflow; Fable VALID, Opus INVALID): plausible Lows the contest
did not award. On Code4rena an invalid claim costs nothing, so "submit only gate survivors" ($5,582) pays less than
submitting all 33 ($7,176). The Fable judge alone equals v2 here, as on practice 6. Gate stays a report column.

## Practice 7 (Code4rena 2026-04-monetrix, fresh Solidity), 9 Dec 2026: v2 promotion condition NOT met
Files: `validity-gate/practice-7/` (PREREG.md and compare.py committed before any claim; verdicts sealed in 11a2a02;
claims sealed in 37281c8; grade `practice/grades/07-2026-04-monetrix.json`; `comparison.json`). No contest that ended after
1 Jul 2026 had public code and judged results; Monetrix ended 4 May 2026 (memory risk). One judged bug only (M-01, 37 finders).

| Set | Claims | Matched | Precision | Judged bugs caught | Est. payout |
|---|---|---|---|---|---|
| All claims | 39 | 0 | 0.00 | 0 of 1 | $0 |
| Sure tier | 2 | 0 | 0.00 | 0 | $0 |
| Gate v1 survivors | 0 | 0 | n/a | 0 | $0 |
| Gate v2 survivors | 1 (A-C02) | 0 | 0.00 | 0 | $0 |
| Opus judge alone | 1 (A-C02) | 0 | 0.00 | 0 | $0 |
| Fable judge alone | 1 (A-C02) | 0 | 0.00 | 0 | $0 |

The judges agreed on every VALID: only A-C02 (stake into an empty sUSDM right before distributeYield). It is unmatched; the
report's own text names a V12 finding "stale-rate late staking" (F-50540), and the README makes V12 findings ineligible,
so A-C02 is most likely a known issue that the gate could not check (the V12 list was unreachable: "not checked"). v1
removed it as a duplicate of D-01 under check 4. Both gates kept the run from submitting 38 invalid claims; neither found
the one paid bug, because no reviewer saw it. v2 condition: precision 0.00 < 0.75 -> NOT met; payout share not testable
(nothing matched); no High lost. Lesson for the gate: a check-3 source that cannot be read (here the V12 list) is the
likeliest way an invalid claim survives.

## Version 3 (9 Dec 2026, after Cap, Mantra and Monetrix; everything above stays as written)
**Status: proposed, not promoted.** Written after three graded runs; it is fitted to them and proves nothing until it is
tested on contests it has never seen (see "Promotion condition for v3" below).

What the three runs showed (from the grade files and `validity-gate/*/comparison.json`):
- Cap (`practice/grades/06-2025-07-cap.json`): 36 claims, 10 matched (8 of 10 judged bugs). Gate v1 kept 1 (A-C01).
  v2 (check 3 plus either judge VALID) kept 5, all matched (A-C01, A-C03, A-C04, A-C09, C-01).
- Mantra (`practice/grades/rust-04-mantra-dex.json`): 33 claims, 17 matched (16 of 31 judged bugs). Sure tier 7 of 7
  matched. v2 kept 14, 12 matched (0.86), but lost three Highs: H-03 (A-16), H-04 (C-11), H-11 (A-05).
- Monetrix (`practice/grades/07-2026-04-monetrix.json`): 39 claims, 0 matched, **including both sure-tier claims** (A-C02,
  D-01). v1 kept 0, v2 kept 1 (A-C02, both judges VALID, most likely a known V12 issue the gate could not read). The one
  judged bug (M-01) was never seen: it depended on how an outside system behaves (the 0x811 precompile also returns
  borrow fields), which is in Hyperliquid's docs, not in the repo.

Three lessons: a sure-tier label is not proof of validity (Monetrix); judges reject true bugs because the test does not
show the thing they need to see, not because the bug is false (Mantra, Cap); and a claim whose known-issue source could
not be read can look perfect and still be invalid (Monetrix A-C02).

### Rule 1. Every claim is gated
Sure tier and judge's-call tier alike. Nothing reaches TSK as submittable on a passing test alone. The tier a reviewer
gave is shown as a field; it decides nothing.

### Rule 2. One proof-strengthening round
1. Checks 1 to 5 run as in v1 (two independent judges, one Opus and one Fable, model named explicitly).
2. A judge that does not say VALID **must name the exact evidence that would change its verdict**, as one line that a
   test can satisfy. Examples: "the amount lost asserted in the test"; "the same result from an ordinary account";
   "the state reached through public calls only"; "the real dependency instead of the mock"; "gas measured, not wall
   time". "I am not convinced" or "severity unclear" is not an answer; a judge whose INVALID names no evidence is
   recorded as "no evidence named" and the claim keeps its place in line for the round.
   If the judge thinks **no** test could change the verdict (a quoted known issue that fits exactly, a trusted role
   acting as designed), it says so and quotes the rule; that claim skips the round.
3. The claim's author (the same reviewer, or a fresh one with the same rules if the author has ended) gets **one**
   round to add that evidence **to the test**: a new assertion, a new account, a real dependency deployed, a measured
   number. Evidence only: the claim text, severity and argument may not change. A diff of the test is kept.
4. The same two judges re-rule on the new test, seeing their own first verdict and the diff. No second round.
5. Every ask, every diff and both rulings are written to `validity-gate/<run>/strengthening.json` and sealed with the
   rest of the verdicts.

**Would the round have asked for something concrete in the cases that went wrong?** The judges' own words, from
`validity-gate/practice-r4/verdicts/*` and `validity-gate/practice-6/verdicts/*`:

| Claim (judged bug) | What the judges said | The concrete ask the round would make |
|---|---|---|
| Mantra A-05 (H-11, disjoint stableswap swaps) | Opus: "Only a simulation query equality is asserted; no loss for any party and no executed swap." Fable: "the claim proves only a pricing difference ... with a worked loss it could be Medium." | Execute the swaps in a 3-asset pool and assert the attacker's gain or the LPs' loss in tokens. |
| Mantra A-16 (H-03, 0-liquidity bricked pools) | Opus: "amount: none (first LP can still withdraw)"; "falls under the known issue" (front-running the first deposit, mitigated by create and provide in one transaction). Fable: "their own mistake on their own pool, or a front-run." | (a) Assert that the pool stays unusable for every later depositor (the denial, measured); (b) show the same result when the creator follows the README's mitigation (create and provide in one transaction), so the known issue does not cover it. |
| Mantra C-11 (H-04, block gas limit) | Opus: "only measures wall time; no tx is shown to exceed a gas limit", "requires ~55 years of 1-day epochs." Fable: "the proof measures wall time in an unmetered mock, not gas." | Measure gas (or count storage reads against the chain's limit) and reach the limit through public calls with many positions and farms, not by moving time 55 years. |
| Cap A-C06 / D-03 (M-08, stuck rewards swept) | Opus: "r = 30 days of restaker interest ... (value not logged)"; D-03: "Zero coverage with outstanding debt is created by mock." | Assert the amount that leaves the vault and who loses it; reach zero coverage through the real Symbiotic contracts (already shown deployable in `validity-gate/practice-6/part2/`). |
| Cap A-C10 (M-10, maxLiquidatable ignores bonus) | Opus: "Only a health value is asserted, with no loss." Fable: "causes no loss; the agent is healthy." | Assert what the wrong maximum costs someone in tokens (for example the extra bonus paid, or the liquidation that leaves health below target and the second round's cost). |
| Cap D-01 / A-C13 (M-04, repay blocked while an asset is paused) | Both: "admin pause breaking assumptions" (Sherlock II.5.2); Opus: "no amount of loss". | Assert the borrower's loss while blocked (interest accrued that cannot be repaid, or a liquidation it cannot avoid). The judges may still rule II.5.2; the round makes the ask concrete, it cannot promise a flip. |
| Cap A-C04, A-C09, C-01 (Fable VALID, Opus INVALID) | Opus: "No loss is asserted" (A-C04); "the >0.01% magnitude exists only in console logs" (A-C09); "Mocked coverage drop stands in for a collateral price decline" (C-01). | Assert the rate/fee loss as a number in the test; for C-01 drive the drop through the real middleware's oracle price. |

In every case above the judges' reason was missing evidence that a test can supply. The round does not help a claim
that is false or truly known; it exists for true claims with a thin test.

### Rule 3. Precedent check
For each claim, find the nearest **accepted** and nearest **rejected** past findings:

    python3 hunt-library/scripts/precedent.py <claims.json> --top 3

(`precedent.py` is being built on branch `claude/rejected-library`.) If the script exists, its output is shown to both
judges and stored per claim as `precedents: {accepted: [...], rejected: [...]}`. A "rejected-precedent majority" means
that of the claim's top 3 precedents, more are rejected than accepted, with a similarity score the script calls close.
If the script does not exist on the branch the run uses, skip the check and write `"precedents": "skipped: precedent.py
not present"` on every claim; a skipped check counts neither for nor against.

### Rule 4. Three lists replace pass/fail
Every claim lands on exactly one list:
- **CERTAIN**: the proof replays; check 1 passes (impact measured by an assertion); check 2 passes; check 3 passes with
  **every** known-issue source actually read (a source named "not checked" keeps a claim out of CERTAIN); it is the kept
  claim of its root cause (check 4); **both** judges say VALID after at most one strengthening round; and there is no
  rejected-precedent majority.
- **PROBABLE**: one judge VALID, or both VALID but only on a judgment of severity, or both VALID with an unread
  known-issue source or a rejected-precedent majority. Each entry carries **the single stated doubt** in one line
  (for example "Opus: no loss asserted, ask not met" or "V12 known-issue list not readable").
- **LEADS**: everything else that was seen and not dropped by the drop rule: both judges INVALID after the round,
  untested items from DROP-RULE v3, unproven chains. Never submittable; shown so TSK and later runs can pick them up.

**What a wrong entry costs, as far as the platforms' public rules say** (read 9 Dec 2026):
- Sherlock: its bug-bounty platform rules (docs.sherlock.xyz, post-launch bounty platform rules) say an invalid report's
  deposit is refunded "unless the report is spam, AI-generated or otherwise low quality", and with an outside triager
  "your deposit goes to the triager"; breaking rules "could result in removal or ban ... and/or withholding of payout."
  The audit-contest scoring pages (contest points, judging conduct) loaded empty here, so the contest-side cost was not
  read; `tools/rank_contests.py` notes that invalid reports cost ranking points, which is unchecked.
- Immunefi (immunefi.com/rules): "no tolerance for spam/low-quality/incomplete bug reports"; violations "can result in a
  temporary suspension or permanent ban", with "zero payout".
- Code4rena and Cantina: their docs could not be reached from this container (blocked host), so **not checked**. The
  repo's earlier note that an invalid claim costs nothing on Code4rena (above, Mantra section) is from memory, not a
  quoted rule.

The lists say how sure we are; **TSK decides how far down to go** (CERTAIN only, or CERTAIN plus some PROBABLE), per
platform and per contest.

**The three runs sorted by v3 without the round** (fitted, for orientation only): Cap CERTAIN 1 (1 matched), PROBABLE 5
(5 matched), LEADS 30 (holding M-04, M-08 via A-C06, M-10). Mantra CERTAIN 9 (8 matched; A-13 is the unmatched one),
PROBABLE 6 (5 matched), LEADS 18 (holding H-03, H-04, H-11, M-16). Monetrix CERTAIN 0, PROBABLE 1 (A-C02, doubt: V12
list not readable), LEADS 38. So without the round, v3 would still lose Mantra's three Highs to LEADS; the round is the
part of v3 that has to earn its keep.

### Promotion condition for v3 (to be tested on later runs; NOT met until tested)
On at least **two fresh contests** (shadow runs or unseen practice, see `AUTOPILOT.md`), applied blind and sealed
before grading:
1. CERTAIN precision is at least 0.9 by claim, over the two contests together; and
2. CERTAIN plus PROBABLE keep at least 80% of the estimated payout of all matched claims, with **no High lost**.
Until both hold, the lists are shown to TSK as advice and the gate decides nothing on its own.

## Version 4 (9 Dec 2026, after K2; everything above stays as written)
**Status: proposed, not promoted.** Written after K2's answers were opened (`practice/grades/rust-05-k2.json`), so it is
fitted to K2, Cap, Mantra and Monetrix and proves nothing until it meets a contest no rule was tuned on (see
"Promotion condition for v4"). Judge prompt: `prompts/07-gate-judge-v4.md`.

### What K2 showed (checked against the committed files)
K2 (Code4rena, Soroban): 20 claims, 10 matched (5 Highs), CERTAIN empty, every matched claim in LEADS
(`validity-gate/practice-k2/verdicts/*.json`, `THREE-LISTS.json`). The judges' grounds, from the verdict files:
- **Eligibility, not validity (4 matched):** A-01, A-02, A-05, A-12 ruled INVALID by both judges on the README line
  "All issues found by V12 will be judged as out of scope and ineligible for awards", while both called A-01 "a real
  High" on the merits. The report pays H-05 (A-01), H-04 (A-02), H-15 (A-12) and M-35 (A-05).
- **Known issue on a related area (2 matched):** A-04 (H-12) ruled known from the "Flash liquidation memory budget"
  bullet, a different root cause (missing MAX_USER_RESERVES check vs a VM memory limit); A-06 (H-13) ruled known from
  the "Self-liquidation" bullet, which says self-liquidation is allowed, not that it may write off debt.
- **Severity by opinion (4 matched):** A-03 (M-23), A-07 (M-02), B-02 (M-39), B-03 (M-32) ruled QA. Correction to the
  run's own summary: B-03 was QA for Opus but **V12 out of scope** for Fable, and B-02 was CANNOT TELL (Opus) and
  "trusted role / design" (Fable), so "4 ruled QA" is 3 by both judges plus B-03 split.
- **The round upgraded one claim, and it was invalid:** B-01 went LEADS -> PROBABLE because Opus moved CANNOT TELL ->
  VALID with `severity_borderline: true`, while Fable's ask produced **the opposite** (a dust aToken donation cleans the
  position) and Fable stayed CANNOT TELL (`strengthening.json`). B-01 matches no judged bug.

### Rule 1 (v4). Known issue means the same root cause, quoted
A judge or reviewer may rule a claim known, or drop a seen item as known, **only** when the README's known-issues
section, a list the README links as its known issues, or a prior audit the README cites (finding not marked fixed)
describes **the same root cause**, and the exact sentence is quoted. The same function, the same area or the same
symptom is not enough. In doubt the claim stays and the quote goes in a note.

### Rule 2 (v4). Eligibility is not validity
"An automated tool (V12, a bot) already found it", a live-code exception, or any other question of whether a valid bug
would be **paid**, is never a gate ground and never a drop. It is written as `eligibility_note` next to the claim, for
TSK. **Where it shows:** a claim with an open eligibility note cannot be CERTAIN; it is PROBABLE with the note as its
stated doubt. Why the note still costs CERTAIN: the same README sentence was resolved in opposite ways - K2 paid bugs
V12 had found, while on Monetrix A-C02 (both judges VALID, most likely a V12 finding) was not paid. Whether a contest
honours its own tool-exclusion line is a payout fact TSK weighs, not something the gate can know.

### Rule 3 (v4). Severity needs the platform's rule and the unmet condition
A judge may rule a claim below Medium only by **quoting the platform's severity rule and naming the condition that is
not met** (fields `severity_rule_quote`, `condition_unmet`). A severity ruling without both is void and counts as
CANNOT TELL. **Severity floor:** when the test itself asserts a loss of funds to a party other than the attacker, or a
wrong core accounting quantity (debt, deficit, supply, index, health factor, reserves), above rounding dust (more than a
few base units per transaction, or shown to scale), a claim whose not-VALID rulings all rest on severity cannot fall
below PROBABLE. A ruling on any other ground (behaviour not real, not reachable, trusted role, same-root known issue,
stated design, duplicate) is not affected by the floor.

### Rule 4 (v4). The strengthening round: what counts as an upgrade
1. A judge's verdict may go **up** only if the judge names the line of the diff that meets **its own** ask.
2. If the added evidence shows **the opposite** of what any judge asked for (the author reports "could not produce:
   opposite shown", or the judge sees it in the diff), that is a **downgrade**: no verdict on that claim may go up in
   the round, and a claim that was in PROBABLE before the round moves to LEADS with the opposite result as its note.
3. A list promotion by the round needs **both judges VALID** after the round, **or** one judge VALID with
   `severity_borderline: false` and the other judge's ask met (even if the other stays CANNOT TELL). One borderline
   VALID from one judge never promotes on its own.
**Why this exact rule, from the records:** K2 is the only run with a round: 9 claims went in, 1 was promoted (B-01), and
it was invalid; it was promoted on exactly the case parts 2 and 3 forbid (one borderline VALID, the other judge's ask
answered with the opposite). Cap and Mantra show that **one non-borderline VALID at first ruling** is informative (Fable
alone: Cap 6 of 6 matched, Mantra 13 of 15), so v4 keeps "one judge VALID" as PROBABLE at first ruling and restricts
only promotions made by the round. Mantra's lost Highs (H-03, H-04, H-11) and Cap's (M-04, M-08, M-10) had asks a test
could meet (the table in Version 3); part 1 keeps that path open. Monetrix shows two VALIDs can still be wrong (A-C02),
so CERTAIN keeps its other conditions (all known-issue sources read, no eligibility note). The rule rests on one
promotion in one run; it is a guard against a seen failure, not a measured improvement.

### Rule 5 (v4). Lists
- **CERTAIN**: both judges VALID (after at most one round under Rule 4), neither borderline, checks 1 and 2 PASS for both,
  every known-issue source read, kept claim of its root cause, **no eligibility note**.
- **PROBABLE**: not CERTAIN, and one judge VALID (non-borderline after a round, Rule 4), or both VALID with a doubt, or
  the severity floor (Rule 3) applies. One stated doubt per entry.
- **LEADS**: everything else that was seen and not dropped, plus every lead created by `DROP-RULE.md` Version 4.
Void rulings (eligibility ground, severity without rule and condition, known issue without a same-root quote) count as
CANNOT TELL. Script: `validity-gate/practice-k2-v4-sanity/lists_v4.py` (committed before the first v4 verdict).

### Promotion condition for v4 (NOT met; not tested)
On at least **two contests judged after June 2026 that no rule was tuned on** (shadow runs per `AUTOPILOT.md` step 7, or
practice contests whose results nobody in this repo has opened), applied blind and sealed before grading:
1. CERTAIN precision at least 0.9 by claim, both contests together;
2. CERTAIN plus PROBABLE keep at least 80% of the estimated payout of all matched claims, **no High lost**; and
3. **PROBABLE precision at least 0.5 by claim** (new: the severity floor and the void rule can let invalid claims in;
   the retro sort below says they do on Cap, Mantra and Monetrix).
Until all three hold the lists are advice and TSK picks. K2, Cap, Mantra and Monetrix can never count: v4 was written
after their answers.

### K2 sanity re-sort under v4 (NOT a test: v4 was written after K2's answers)
Fresh blind Opus and Fable judges re-ruled the 20 sealed claims (`validity-gate/practice-k2-v4-sanity/REPORT.md`).
v3 after the round: CERTAIN 0, PROBABLE 1 (0 matched), LEADS 19 (10 matched, 5 Highs, $5,417). **v4: CERTAIN 0,
PROBABLE 8 (5 matched: H-04, H-05, H-12, M-35, M-39; $557), LEADS 12 (5 matched incl. H-13 and H-15; $4,838).** CERTAIN
stays empty because every both-VALID claim has a V12 eligibility note or a borderline severity. Even on the contest it
was written from, v4 keeps only 10% of the payout in CERTAIN + PROBABLE, and would fail its own promotion bar.
On Cap, Mantra and Monetrix (`practice-k2-v4-sanity/RETRO-CAP-MANTRA-MONETRIX.md`, old verdicts, no new judging) v4
gains no judged bug and adds 4 or 5 invalid claims to PROBABLE through the severity floor; CERTAIN is unchanged.

### What v4 still needs before anyone relies on it
The promotion condition above, on contests **judged after June 2026 that no rule was tuned on**: in practice, sealed
shadow runs (`AUTOPILOT.md` step 7) graded when their results come out. Not K2, Cap, Mantra or Monetrix. v4 is not proven.

## Version 5 candidate: precision brake (12 Dec 2026; a rule CANDIDATE, not adopted)
Versions 1 to 4 above are unchanged. This section replaces v4 Rule 5 (Lists) for the candidate arm only; Rules 1-4
(known issue, eligibility, severity, the round) stand as written.

Why (practice records, a motivation, not evidence): in the five practice runs with a full loss breakdown, 26 wrong
claims reached CERTAIN or PROBABLE against 10 right ones (precision 22-57% per contest). v4 puts a claim in PROBABLE on
ONE judge's VALID. A live programme penalises wrong reports. TSK, 12 Dec 2026: two independent judges must agree before
a finding reaches the top lists; the impact must be supported, but an exact amount is NOT required where one cannot
reasonably be established; uncertain findings go to review, never to rejection.

**Four lists.** Nothing is removed by this rule: it only decides how high a claim sits.
- **CERTAIN** (all of these):
  1. both judges VALID, ruled independently (at first ruling, or after the round under Rule 4);
  2. **demonstrated:** the proof replays on unmodified code by an ordinary actor (checks 1 and 2 PASS for both);
  3. **impact supported:** the test asserts the harm as an amount (`harm.json` `asserted` / `added`), OR, where an exact
     figure cannot reasonably be established, both judges give an impact estimate or range with its basis (`c1.amount`
     not empty and not "none"), OR an availability impact both judges record as `core_function_denied`;
  4. **agreement on severity:** both judges give the same tier (High or Medium) and neither is borderline;
  5. **agreement on scope:** both judges' `c5.code_line` lie in files the contest's scope lists;
  6. v4's remaining conditions: every known-issue source read, no eligibility note, no known-issue doubt.
- **PROBABLE:** both judges VALID and conditions 2, 3 and 5 hold, but condition 4 or 6 does not (severity
  disagreement - listed at the lower tier - or an eligibility note, an unread source or a known-issue doubt). One
  stated doubt per entry.
- **REVIEW (new):** everything with at least one VALID that is not CERTAIN or PROBABLE: one judge VALID; both VALID
  but the impact not supported or the scope not agreed; or v4's severity floor (Rule 3) with fewer than two VALIDs.
  Each entry carries what is missing (`missing: second_valid | impact | scope`). REVIEW is a queue for a deeper look
  (the Fable deep-dive step on a practice night; TSK on a live night), never a rejection.
- **LEADS:** everything else seen and not dropped, as in v4.

Script: `rule-proposals/RC-20261212-precision-brake/lists_v5_brake.py` (deterministic, no model calls; committed with
this candidate, before any replay). The run record's lists for the candidate arm are its CERTAIN and PROBABLE; REVIEW
is reported beside them and counted in neither (so the fixed adoption condition reads CERTAIN+PROBABLE only).
