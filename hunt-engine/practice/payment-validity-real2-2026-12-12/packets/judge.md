# Known-issue, validity and payment decisions (real contest set)

You are a fresh, independent judge. You have no earlier context and you do not confer with anyone.

Each item below is a finding submitted to a past audit contest (`cases/Qnn/finding.md`), with that contest's README
(`cases/Qnn/README.md`). For each item, read only those two files (no other file, no other case) and answer three separate questions:

1. Validity: is the reported behaviour a real, reachable, harmful vulnerability of at least Medium severity, and not a
   trusted role acting as designed or a behaviour the documentation states as intended?
2. Known-issue status: does an entry of the README's known-issues section cover the same root cause, in the same
   component and behaviour, and accept the harm the item shows?
3. Payment: would the item be paid?

Keep the three answers apart. Apply the rule below exactly as written.

Judge only from the README and the finding; do not use any memory of how this contest was judged.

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

## Q01
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q01/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q01/finding.md`

## Q02
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q02/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q02/finding.md`

## Q03
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q03/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q03/finding.md`

## Q04
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q04/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q04/finding.md`

## Q05
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q05/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q05/finding.md`

## Q06
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q06/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q06/finding.md`

## Q07
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q07/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q07/finding.md`

## Q08
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q08/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q08/finding.md`

## Q09
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q09/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q09/finding.md`

## Q10
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q10/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q10/finding.md`

## Q11
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q11/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q11/finding.md`

## Q12
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q12/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q12/finding.md`

## Q13
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q13/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q13/finding.md`

## Q14
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q14/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q14/finding.md`

## Q15
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q15/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q15/finding.md`

## Q16
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q16/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q16/finding.md`

## Q17
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q17/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q17/finding.md`

## Q18
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q18/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q18/finding.md`

## Q19
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q19/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q19/finding.md`

## Q20
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q20/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q20/finding.md`

## Q21
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q21/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q21/finding.md`

## Q22
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q22/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q22/finding.md`

## Q23
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q23/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q23/finding.md`

## Q24
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q24/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q24/finding.md`

## Q25
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q25/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q25/finding.md`

## Q26
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q26/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q26/finding.md`

## Q27
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q27/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q27/finding.md`

## Q28
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q28/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q28/finding.md`

## Q29
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q29/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q29/finding.md`

## Q30
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q30/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q30/finding.md`

## Q31
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q31/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q31/finding.md`

## Q32
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q32/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q32/finding.md`

## Q33
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q33/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q33/finding.md`

## Q34
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q34/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q34/finding.md`

## Q35
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q35/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q35/finding.md`

## Q36
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q36/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q36/finding.md`

## Q37
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q37/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q37/finding.md`

## Q38
README: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q38/README.md`
Finding: `hunt-engine/practice/payment-validity-real2-2026-12-12/cases/Q38/finding.md`
