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
