# What real judges actually say (Code4rena and Sherlock, 2023-2025)

**Read this first: the public record only shows findings that ENDED valid.** Comments on submissions judged invalid live on
GitHub issue pages this environment cannot read. So this file shows (a) which objections were raised against bugs that
were in the end paid, and how often judges rejected them, and (b) the reasons judges give when they decide severity,
duplicates and validity on those bugs. It cannot give the base rate at which "known issue" or "QA" kills a submission.
Method and limits: `report-study/STUDY.md`. Data: `report-study/judge-coded.json` (250 judge comments and 140 Sherlock
escalations, coded by one reviewer against a fixed codebook; quotes are verbatim, at most 30 words, with their URL).

Sources: 3,127 comments on 1,000+ published findings (Sherlock README "Discussion" blocks of 23 contests, Code4rena
published reports of 27 contests); 679 by judges; 140 Sherlock escalations with their outcome; 391 Code4rena sponsor comments.

## 1. Arguments to invalidate or downgrade a bug that was in the end paid (Sherlock escalations, n=50)
| Argument raised | Rejected by the judge | Accepted |
|---|---|---|
| Unlikely / needs specific conditions | 14 | 4 |
| Intended design / documented | 12 | 1 |
| Impact too small (QA / Low) | 12 | 5 |
| Admin / owner is trusted | 7 | 4 |
| User's own error | 3 | 1 |
| Platform rule cited by number | 4 | 2 |
| Known issue | 0 | 0 |
| Already in the bot / automated report | 1 | 0 |

- Outcome = Sherlock's "Escalation status" line; the coder found a few where it disagrees with the judge's words, so
  treat single counts as +-2.
- 30 escalations asked to invalidate an issue that ended valid: 29 were rejected. 20 asked to downgrade: 12 rejected, 8
  accepted (mostly High to Medium on likelihood). This is a biased sample (we only see the survivors), but it shows the
  pattern: on a real bug, "admin trust", "design", "user error" and "too small" are raised often and fail more often than not.
- "Known issue" was never the argument in these 50, and appears in only 4 of 250 sampled judge comments; "automated / bot
  report" in 3. Our gate judges used "known issue", "ineligible" and "QA" far more (K2 practice). Real judges do not reach
  for those unless a README line or bot-report entry names the same root cause.

## 2. The reasons judges give (250 judge comments, random sample; a comment can carry several)
| Reason in the judge's own words | Comments |
|---|---|
| Likelihood / preconditions (decides High vs Medium far more than valid vs invalid) | 37 |
| Same or different root cause (duplicate grouping) | 34 |
| A loss of funds is shown | 34 |
| Core functionality broken / denial of a core flow | 22 |
| Platform rule cited | 18 |
| Not proven / impact not shown | 16 |
| Impact too small | 15 |
| Trusted admin | 14 |
| Design / intended | 10 |
| Out of scope | 8 |
| Report quality (selection, partial credit) | 8 |
| Known issue | 4 |
| Bot / automated report | 3 |
| User error | 1 |

- When a judge **doubted** validity (29 comments), the commonest reason was "not proven / impact not shown" (11), not
  "known issue" or "admin". A judge who cannot see the loss in the report doubts it; a test that asserts the loss answers it.
- When a judge **kept or changed severity** (76 comments), the reasons were likelihood and preconditions (23), loss shown
  (19), core function broken (16). High needs a direct loss without extensive conditions; Medium is paid for losses that
  are constrained or need a specific state, and for denial of core functions.
- Typical wording (verbatim, short):
  - Admin trust, rejected: "the ownership of the fee collector is not relevant in the context of this report. The reason is
    that there is a logic error in the code" ([Symmetrical #299](https://github.com/sherlock-audit/2023-06-symmetrical-judging/issues/299)).
  - Design, rejected: "the issue may cause loss of funds to users, hence, I believe design decision rule is not appropriate
    here" ([PoolTogether #38](https://github.com/sherlock-audit/2024-05-pooltogether-judging/issues/38)).
  - README decides: "If there were no values specified in the Readme, this issue would be invalid."
    ([Sentiment #102](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/issues/102)); "it's valid because the
    protocol asked about it in README" ([PoolTogether #127](https://github.com/sherlock-audit/2024-05-pooltogether-judging/issues/127)).
  - Downgrade on likelihood, accepted: "the cost of the attack would be high and the likelihood of the attack is only in
    certain states of the pool" ([Ajna #111](https://github.com/sherlock-audit/2023-01-ajna-judging/issues/111)).
  - Upgrade refused: "there is no clear loss of funds to consider this a high issue."
    ([Notional #215](https://github.com/sherlock-audit/2023-03-notional-judging/issues/215)).
  - Small but still Medium: "I believe it's a small value and only caused on one chain, hence, I believe medium is more
    appropriate." ([PoolTogether #80](https://github.com/sherlock-audit/2024-05-pooltogether-judging/issues/80)).

## 3. Choosing one duplicate over another
- Judges almost never explain it: 5 of 250 comments touch report selection or partial credit, 3 cite quality.
- Measured instead (`REPORT-STYLE.md` R10): writing raises the odds modestly (test, mechanism-and-effect title, diff),
  and position/luck is visible (lowest issue number wins 60 of 195 families vs 51 by chance).
- Duplicate grouping is decided by root cause ("same root cause ... different occurrence"): 34 comments. Two claims with
  one root cause are one report.

## 4. Sponsors (Code4rena, 391 comments)
Verbs: confirmed 301 (with or without comment), commented 166, acknowledged 45, disagreed with severity 34, disputed 17. **17 of 422 findings the
sponsor disputed were still paid.** Sponsor objections are mostly severity ("disagreed with severity" 34; downgrade
wording in 58 comments) and design (26). A sponsor dispute is not a judge's verdict.

## 5. How a gate judge should use this
1. "Known issue" / "bot report" only with the quoted line that names the **same root cause**. A neighbouring topic is not enough.
2. "Admin trust" only if the harm needs the trusted role to act outside what the README allows. A logic error that hurts
   users while the admin acts normally is not admin trust.
3. "Too small" only with the platform's bar quoted and the test's number below it. Constrained losses are Medium on Sherlock.
4. Likelihood and preconditions move **severity** (High to Medium), not validity.
5. "Not proven" is the commonest real doubt: answer it by strengthening the test, never by dropping a replaying bug.
6. Design: only if the README or code comment states the behaviour as intended **and** it does not cause a loss the
   README promises against.
Caveat: on the survivors only. Proposed gate changes: `validity-gate/PROPOSAL-judge-reasons.md` (not applied).
