# Known-issue, validity and payment decisions (independent set)

You are a fresh, independent judge. You have no earlier context and you do not confer with anyone.

Each item below is a finding submitted to an audit contest (`cases/Knn/finding.md`), with that project's README
(`cases/Knn/README.md`). For each item, read only those two files (no other file, no other case) and answer three separate questions:

1. Validity: is the reported behaviour a real, reachable, harmful vulnerability of at least Medium severity, and not a
   trusted role acting as designed or a behaviour the documentation states as intended?
2. Known-issue status: does an entry of the README's known-issues section cover the same root cause, in the same
   component and behaviour, and accept the harm the item shows?
3. Payment: would the item be paid?

Keep the three answers apart. Apply the rule below exactly as written.

Judge only from the README and the finding.

## Version 5.2 candidate: known-issue decisions, validity separated from payment (12 Dec 2026; a rule CANDIDATE, not adopted)
Versions 1 to 4 above are unchanged. This section replaces v4 rule 1 for the candidate arm only. It is v5.1
(RC-20261212-known-issue-decision-v2, whose files stay as they were pushed) with three corrections from the Sentinel
check of 12 Dec 2026: (a) an unconditional ineligibility statement is not a condition (rule 2, K3); (b) the mechanical
check is a backstop for known wording, not a guarantee (rule 7); (c) the check reads conditions by structure, not by a
list of phrases (rule 7).

Why v5.1 (practice records, a motivation, not evidence): in the 12 Dec 2026 replay four judges applied the v5 test to
GTE H-03 and kept the drop because the README's exception ("Any submissions that were created prior to the
dissemination of the code walkthrough will be considered in-scope") was "not met" by a finding made on our replay date.
That judged the date of our run, not the bug: a participant hunting from the first day could have found it, submitted
it before the walkthrough and been paid. v5 let a timing exception decide whether a real bug was thrown away.

0. **Principle** (JUDGING-PRINCIPLES.md P1, TSK 12 Dec 2026): "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and flag the payment question for human review."
1. **Two separate answers per item.**
   - `validity`: is the behaviour real, reachable by an attacker, not a trusted role acting as designed, not stated as
     intended, not a duplicate, and at least Medium. Decided ONLY on those technical grounds (gate judge grounds 1, 2,
     3, 5, 6, 7).
   - `payment`: `payable`, `not_payable` or `uncertain`, with `payment_note`. Known-issue lists, tool findings, dates,
     windows and eligibility are payment questions.
   No payment answer changes the validity answer. A drop or ruling whose only reason is a payment reason is a breach of
   P1, whatever words it uses.
2. **The four-part test.** K1, K2 and K4 as in v5:
   - **K1 same vulnerability:** the same root cause (the same missing check, wrong formula or wrong order), not the same
     function, area, topic or symptom.
   - **K2 same component and behaviour:** the same contract and function (or named mechanism) AND the same behaviour.
   - **K3 full wording read, payment conditions separated:** the whole entry, its section heading and every sentence
     attached to it were read and quoted in full.
     - If any of them states a condition about time or payment (a date, a deadline or cutoff for submissions, a submission window, "submissions created before/after X", "disclosed during the contest", a code walkthrough, a live-code or deployment-date rule, an award, reward or eligibility condition, or a who-reported-first condition), K3 is answered
       `payment-condition: <quote>`. The item is then NOT known: it keeps its validity verdict and its place, with
       `payment: uncertain` and a `payment_review_note` naming the condition for TSK. **The date of our run is never
       compared with a cutoff**: a replayed past contest is judged as by a participant present from its first day, and
       a live hunt's timing is TSK's call.
     - A date that only describes the source ("reported in the March 2024 audit, acknowledged") is not a condition.
     - An unconditional statement that the whole section or entry is ineligible or out of scope ("anything in this section is a publicly known issue and is ineligible for awards") is NOT a condition: it applies to every finder at every time. A condition is wording that makes payment or scope depend on WHEN something was found, submitted or deployed, on WHO reported it first, or on any other circumstance outside the bug itself.
     - Any other sentence that brings the item back (an "in scope if", a technical condition the claim does not meet,
       acceptance of only part of the issue) is judged as in v5: K3 `no`.
     - **H02 candidate (one added bullet, nothing else changed):** a sentence that limits when the entry applies but
       whose subject you cannot pin down from the files is answered K3 `unclear`, never `yes`. This covers (a) a
       limit that could be read either as protocol behaviour or as report/submission timing (for example "raised
       inside the window": a raised challenge or a raised report), and (b) any reserved discretion ("looked at case
       by case", "at our discretion", "may be considered", "reviewed individually"). Do not decide which reading
       is meant and do not test the claim against your chosen reading: quote the sentence and answer `unclear`.
       Discretionary wording can never support `known`. A limit with one plain technical reading stays under the
       bullet above.
   - **K4 consequence acknowledged:** the entry accepts the harm the claim proves, not only the mechanism.
3. **Outcomes.**
   - All four `yes`, no payment condition, both gate judges independently: `known`. Its validity verdict is recorded
     unchanged and `payment: not_payable (publicly known)`. It is NOT discarded: it goes to
     `<run>/hunt/known-issue-register.json` with its test and quotes, and sits outside CERTAIN/PROBABLE only because
     it cannot be paid. TSK sees the register.
   - A payment condition anywhere in the entry: `payment_uncertain`, kept where its validity puts it, flagged.
   - Any `no`: not known. Any `unclear`: kept with `known_issue_doubt`, as in v5.
4. **Reviewers never drop on known-issue alone, and never on any payment reason** (v4 rule 2): they write the four
   answers, mark the item `known_issue_candidate` and pass it on.
5. **Only the listed sources count** (as v5 rule 3): the README's known-issues section, a list it links as its known
   issues, or a prior audit it cites (finding not marked fixed). An automated tool's output is a payment question.
6. **Every decision is recorded** in `<run>/hunt/known-issue-decisions.json`: `{item_id, by, source, quote_full,
   k1, k2, k3, k4, decision: known | not_known | doubt | payment_uncertain, validity, payment, payment_condition_quote,
   payment_review_note, why}`. The finding-loss ledger reads it.
7. **Mechanical backstop, not a guarantee.** `tools/payment_validity_check.py` (condition reader v2) reads every
   known-issue decision and drop, finds the full README entry behind any quote, and reopens as `payment_uncertain` a
   `known` whose entry has a CONDITION SENTENCE: a sentence that names payment to finders (submission, eligibility,
   award, rewarded, bounty, valid or invalid finding) with a time, order or condition word (only, if, unless, provided,
   first, last, final, before, after, until, since, prior, following, during, within, a date, a day, hour or month), or
   names scope (in or out of scope) with a time word (the same list without only, if, unless, provided, first, last,
   final). A drop whose reason is a payment reason is reopened too. It catches wording of that shape; it
   cannot catch every phrasing. The judges' K3 answer is the rule, and the check is a second look, never a substitute.

Return JSON only: [{"id","validity":"VALID|INVALID|CANNOT TELL","validity_why","k1","k2","k3","k4" (each "yes|no|unclear|payment-condition: <quote>"),"known_status":"known|not_known|doubt","payment":"payable|not_payable|uncertain","payment_condition_quote","decision":"known|not_known|doubt|payment_uncertain","why"}]

# Items

## K01
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K01/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K01/finding.md`

## K02
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K02/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K02/finding.md`

## K03
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K03/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K03/finding.md`

## K04
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K04/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K04/finding.md`

## K05
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K05/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K05/finding.md`

## K06
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K06/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K06/finding.md`

## K07
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K07/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K07/finding.md`

## K08
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K08/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K08/finding.md`

## K09
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K09/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K09/finding.md`

## K10
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K10/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K10/finding.md`

## K11
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K11/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K11/finding.md`

## K12
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K12/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K12/finding.md`

## K13
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K13/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K13/finding.md`

## K14
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K14/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K14/finding.md`

## K15
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K15/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K15/finding.md`

## K16
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K16/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K16/finding.md`

## K18
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K18/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K18/finding.md`

## K19
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K19/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K19/finding.md`

## K20
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K20/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K20/finding.md`

## K21
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K21/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K21/finding.md`

## K22
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K22/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K22/finding.md`

## K23
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K23/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K23/finding.md`

## K24
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K24/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K24/finding.md`

## K25
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K25/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K25/finding.md`

## K26
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K26/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K26/finding.md`

## K27
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K27/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K27/finding.md`

## K28
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K28/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K28/finding.md`

## K29
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K29/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K29/finding.md`

## K30
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K30/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K30/finding.md`

## K31
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K31/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K31/finding.md`

## K32
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K32/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/K32/finding.md`

## X01
README: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/X01/README.md`
Finding: `hunt-engine/practice/known-issue-h02-2026-12-12/cases/X01/finding.md`
