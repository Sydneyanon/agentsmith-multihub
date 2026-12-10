# Validity gate, Version 5 candidate: tie-breaker third judge (RC-20261210-tiebreak-judge)

VALIDITY-GATE.md Version 4 stays as written in every rule. This candidate changes only how a claim is placed when the
two judges disagree, and adds one judge for those claims alone. The judge prompt is the one RULES-CURRENT.json names
(`gate_judge_prompt`), unchanged. TSK, 10 Dec 2026: agreed to test it, not to switch it on.

### Rule T1. Each judge's placement vote
After the strengthening round (v4 Rules 2 and 4; a verdict that went up without naming the line that meets its own ask
keeps its value from before the round), each judge's final ruling on a claim is read as one vote:
- **CERTAIN vote:** VALID, not `severity_borderline`, checks 1 and 2 PASS.
- **PROBABLE vote:** VALID with a doubt (borderline, or check 1 or 2 not PASS); or a not-VALID ruling whose only ground
  is `severity` while `floor_applies` is true (v4 Rule 3, severity floor).
- **LEADS vote:** anything else: INVALID, CANNOT TELL, and every void ruling (v4 Rule 5: an eligibility ground,
  severity without the quoted rule and the unmet condition, known issue without a same-root quote count as CANNOT TELL).

### Rule T2. Two judges agree: nothing changes
When both votes are the same, there is **no third judge** and v4 Rule 5 places the claim exactly as today.

### Rule T3. Two judges disagree: a third judge votes
When the two votes differ, one more judge rules on that claim:
1. A **fresh agent**, never a reviewer, author or judge of this run. Its model is named explicitly and written in
   `run.json` as `tiebreak_model` before the gate starts; it must differ from at least one of the two first judges'
   models (with today's pair, one Opus and one Fable, either qualifies). The same model is used for every tie-break of
   the run.
2. It gets exactly what the first judges got for that claim: the kit, the claim, its test after the strengthening
   round (with the diff), `replay.log`, the README and the platform rules, and the current judge prompt. It is **not**
   told that the others disagree, that it breaks a tie, or what anyone ruled, and it is not shown any other arm.
   It may ask for no new evidence: there is no second round for it.
3. Its ruling is read as a vote by Rule T1.

### Rule T4. Placement: two of three
The claim takes the vote that at least two of the three judges share. If all three differ (one CERTAIN, one PROBABLE,
one LEADS vote), it takes PROBABLE. Then the claim-level conditions of v4 Rule 5 still cap it, whatever the votes:
CERTAIN also needs every known-issue source read, the kept claim of its root cause and no eligibility note (otherwise
at most PROBABLE), and v4 Rule 4 part 2 (the round showed the opposite of an ask) still sends a claim to LEADS with
no tie-break. Nothing is dropped by this rule; a claim placed in LEADS stays in LEADS with every verdict attached.

### Records (sealed with the lists)
`gate/tiebreak.json`: one row per claim {claim, votes: {first, second, third or null}, models, placement_v4,
placement_tiebreak, why}. The third judge's full verdict file sits beside the first two (`verdicts/tiebreak-<model>.json`).

### How the arm is run (nested, like RC-20261209-no-mocks and RC-20261209-objection-loop)
Current arm: the v4 lists from the two judges. Candidate arm: the same claims and the same two verdicts, plus the third
judge on the disagreeing claims only, placed by Rules T1-T4. The third judge runs before either arm's lists are sealed
and before any answer is opened; both arms' lists are sealed in the same commit (`seal_predictions.py` once).

### What is measured (fixed 10 Dec 2026, before any arm has run)
Decides: the fixed CONDITION in PROPOSAL.json (copied from `tools/rule_candidate.py`): matched payout in CERTAIN +
PROBABLE higher than the current arm's and precision in CERTAIN + PROBABLE not lower, on the next graded unseen run whose
contest is not in `tuned_on`. Because both arms hold the same claims, a higher matched payout in CERTAIN + PROBABLE is
the same thing as a lower payout of judged bugs left in LEADS.
Reported beside it for each arm, deciding nothing: precision of CERTAIN, of PROBABLE and of CERTAIN + PROBABLE
(matched claims / claims); **judged bugs wrongly dropped** (judged Highs/Mediums whose matching claim the arm put in
LEADS: count, Highs, payout); how many claims went to a third judge and which way each moved; the third judge's tokens.
