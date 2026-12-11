# Live readiness: what must be true before TSK sees a claim on a live bounty

TSK, 8 Dec 2026: "Every claim needs a replayed proof before TSK sees it." "TSK picks the contest and submits himself.
Never submit or create accounts."

## Before a hunt starts

1. The bounty is ticked "Hunt this" by TSK on the hub (or listed in `bounties/selected.json`). Nothing else is hunted.
   Trust 40 or below, or a bond, is never selected automatically.
2. The official page was read: scope, exclusions, known issues, payout model, bond, proof requirements, and whether testing
   against live contracts is forbidden (assume it is). These go into the report.
3. The exact repository and commit in scope are pinned and written into the run. If the scope names deployed addresses,
   the deployed code is compared with the pinned commit and any difference is reported.
4. Work is local only: a clone and a local fork at a fixed block. No transaction is ever sent to a live network.

## Before a claim is shown to TSK

5. Proof replays: `forge test` on the claim's test passes on the pinned code, twice, from a clean build. A claim whose
   proof does not replay is listed as "not proven" and kept out of the payout estimate.
6. Fix check: with the one-line fix applied, the same test fails. This shows the test proves the bug and not the harness.
7. Not noise: not admin-only, not documented behaviour, not in the known-issues list or a previous audit of the same code,
   and inside scope.
8. Second reviewer: an independent reviewer on the other model re-reads the claim and the proof without the first
   reviewer's reasoning and agrees on the root cause and the loss.
9. Duplicate check: the library and the project's public audit reports are searched for the same root cause.
10. Loss is stated in plain words: who loses, how much, under which conditions, and what the attacker needs.

## What TSK gets (Report tab)

11. Per claim: title, severity, plain-English description, proof status, the command that replays the proof, estimated
    payout, how crowded the bug is likely to be, and anything that makes the estimate weak.
12. Per bounty: status (hunting, ready for owner, nothing found), tokens used, and the scope facts from step 2.

## Never

- Never submit, contact a project, or create an account. TSK submits.
- Never pay a bond or any fee. A bond is TSK's decision.
- Never publish a report or a claim; reports hold unsubmitted bugs.
- Never test against live contracts.

## Honest gaps today (8 Dec 2026)

- Steps 3 (deployed code comparison), 6 (fix check) and 9 (search of the project's own audit reports) are not automated;
  the practice pipeline does steps 5, 7 and 8.
- The payout estimate is tuned on contests (shared pools). A standing bounty pays the first reporter only, so its estimate
  needs the chance that someone else already reported the bug; that is not modelled yet.
- The blind score is 1 of 15. Practice runs on old contests found 15 of 35 judged bugs, but the model may have seen them.

## The bar for switching to live (proposed 11 Dec 2026 after TSK's "do what needs to be done"; TSK sets the numbers)

Before live mode is worth switching on, the engine should have shown it on code nobody could remember:
**3 unseen graded runs** (shadow, hold-out or hack replay: `run_record.scorecard_rule`), each with **at least one
judged High or Medium in CERTAIN+PROBABLE** and **at least half of CERTAIN+PROBABLE right** (precision >= 0.5).
`python3 hunt-engine/tools/night_stats.py live-bar` prints where we stand. Meeting it switches nothing: live mode is
TSK's dated word in MODE.json and the worker never edits it. As of 11 Dec 2026: 0 unseen graded runs.
