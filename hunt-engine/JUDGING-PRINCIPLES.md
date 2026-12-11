# Judging principles (standing; above every rule version)

These hold for every reviewer, judge, drop rule, gate and list, current or candidate. They are not rule candidates:
TSK set them directly. A rule version that conflicts with one is wrong and is fixed as a new version.

## P1. Payment never decides validity (TSK, 12 Dec 2026)

> "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and
> flag the payment question for human review."

- **Validity** asks only: is the behaviour real, reachable by an attacker, not a trusted role acting as designed, not
  stated as intended, not a duplicate, and at least the platform's Medium bar. Nothing else.
- **Payment** asks: would it be paid? Known-issue lists, automated tool or bot findings, dates, cutoffs, submission
  windows, code-walkthrough disclosures, live-code and deployment-date rules, first-reporter rules and eligibility
  clauses are payment questions. They are answered separately, as `payable`, `not_payable` or `uncertain`, and never
  change the validity answer.
- **Uncertain payment keeps the finding.** It stays where its validity puts it, with a `payment_review_note` naming the
  condition, for TSK. The date of our own run is never compared with a cutoff: a replayed past contest is judged as by a
  participant present from its first day; a live hunt's timing is TSK's call.
- **Certain non-payment does not delete the finding.** A plain known issue (all of K1-K4, no condition) is recorded as
  valid-but-not-payable with its proof; it is not put forward for submission, and it is not thrown away.
- **Never automatic.** No reviewer drops a finding for a payment reason. A payment reason in a drop or ruling is reopened
  for both gate judges, validity only.

How it is enforced now, without editing a frozen file:
- The frozen v4 rules already agree in letter: DROP-RULE v4 rule 2 and the v4 judge prompt's "Never a ground: payout
  eligibility". The gap was timing exceptions inside known-issue entries (GTE H-03, 2025-07-gte-clob).
- `tools/payment_validity_check.py` (AUTOPILOT.md step 4d) reads every drop, every notes line set aside as known and
  every judge ruling, finds the FULL README entry behind any known-issue quote (a judge quoting a fragment cannot hide
  the entry's exception) and reopens anything that payment or a time condition decided, for the wording it knows (a
  backstop, not a guarantee). Exit 1 on any hit.
- Candidate v5.1 (`rule-proposals/RC-20261212-known-issue-decision-v2`) writes P1 into the drop rule and judge prompt;
  it is adopted only by measurement, like every candidate.
- Candidate v5.2 (`rule-proposals/RC-20261212-known-issue-decision-v3`) adds: a blanket "ineligible for awards" line is
  not a condition; the check (reader v2) reads condition sentences by shape, and is only a backstop.
- `tests/test_judging_principles.py` keeps P1's text, the frozen baseline's agreement with it and the check's behaviour
  on real and synthetic timing cases from changing silently.
