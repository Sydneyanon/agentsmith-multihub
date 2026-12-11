# The decision engine (12 Dec 2026)

TSK, 12 Dec 2026: "start treating the reviewer system as a specialist engine in its own right." The finding engines
(reviewers' first pass, chain step, fuzzers, static tools) produce suspicions. The **decision engine** is everything
that decides what happens to a suspicion after it exists: the reviewer's keep/drop call, the drop rule, the harm step,
the two gate judges, the strengthening round and the list rule. The weakness report of 12 Dec 2026 showed that, in
practice runs, about as much judged payout is lost to these decisions as to not finding bugs at all.

## What it is measured on
- **Kept-valid:** judged High/Medium bugs that were suspected and reached CERTAIN or PROBABLE.
- **Discarded-valid:** judged bugs that were suspected and then lost by a decision (`suspected_dropped`,
  `proven_judged_out`), by `decision_kind` (known_issue, severity, not_reproduced, ...): `tools/loss_ledger.py`.
- **Kept-wrong:** claims in CERTAIN or PROBABLE that match no judged bug (`false_in_list`).
- **Scope accuracy:** judged bugs lost to known-issue, out-of-scope or eligibility decisions.
These live on the LIVE READINESS board (`tools/scoreboards.py`), apart from the historical and unseen boards.

## How it improves
Only by rule candidates measured on unseen graded runs (`tools/rule_candidate.py`), one deciding candidate at a time,
like every rule. The finding-loss ledger (`autopilot/finding-loss-ledger.json`) is its training data: every lost bug
with the decision, the quoted reasoning and what would have kept it. A candidate aimed at the decision engine names a
`decision_kind` it fixes. Current candidates: RC-20261212-known-issue-decision (known_issue), RC-20261212-precision-brake
(kept-wrong), RC-20261209-judge-reasons (severity and known_issue rulings by the judges), RC-20261211-angle-widening
(wrong_angle).

## What the first ledger shows (practice runs only; information, not evidence)
Of the judged payout lost in the five runs with a breakdown, the decided losses were: known-issue calls 2 bugs ($12,925),
reviewers or judges calling it low severity 3 bugs ($1,453). Correction withdrawn (12 Dec 2026): a same-day note said GTE H-03 ($8,711) "was probably a correct drop" because the
README's exception pays only findings made before the code walkthrough. That let a timing exception decide validity. H-03
stays a decided loss; the payment question is separate (JUDGING-PRINCIPLES.md P1; the ledger row keeps the withdrawn
note in `note_history`). Two of the severity losses were reviewers dropping an item
as "low" themselves, which DROP-RULE v4 does not allow as a drop reason (it should have gone to the judges).
