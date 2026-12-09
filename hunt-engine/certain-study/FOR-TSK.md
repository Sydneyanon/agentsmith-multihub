# CERTAIN, by evidence: one page for TSK (9 Dec 2026)

**What CERTAIN would mean.** A claim is CERTAIN when anyone can check all of this by reading and re-running its test:
1. The test passes on the contest's own code, unchanged.
2. The person causing the harm is an ordinary user: no admin, owner, operator or other trusted role acts.
3. The test **asserts the harm as a number**: funds lost, or a core figure (debt, shares, supply, health) wrong. A
   revert or a changed flag alone is not enough.
4. The harm is more than dust.
5. Fixing the stated cause in the code makes the test fail (we apply the fix and re-run it).
6. It is a direct finding, not a chain stitched together from other reviewers' facts.
7. Two separate model readers do not both point to a known-issue line with the same cause.

Conditions 2, 3, 4 and 7 come from two readers (one Opus, one Fable) who never see the judges' views or any outcome. A
condition holds only when both readers agree. The judges no longer decide CERTAIN. Their views, and a hostile reader's
strongest objection, are shown to you next to each claim.

**How it would have done (fitted on these four contests, so not proof):**

| Contest | CERTAIN | Right | Real bugs carried (Highs) | Share of our payout | Today's rule (both judges VALID) |
|---|---|---|---|---|---|
| Cap | 6 | 5 | 5 (0) | 74% | 1 claim, 1 right |
| MANTRA | 10 | 10 | 10 (7) | 59% | 9 claims, 8 right |
| K2 | 4 | 3 | 3 (2: H-04, H-05) | 8% | **empty** |
| Monetrix | 0 | - | 0 (there were none to find) | - | 1 claim, wrong |
| **Total** | **20** | **18 (9 in 10)** | **18 (9 Highs)** | **56%** | 11 claims, 9 right, 16% |

The 2 wrong ones: one needs a state no one can reach, and one is dust. In both cases both hostile readers said so.

**What is still unproven.**
- These numbers were measured on the same four contests the rule was built from. When a computer search picked rules on
  three contests and tested them on the fourth, none held 9 in 10: they landed between 4 and 7.5 in 10. On a new
  contest, expect 7 to 9 in 10, not a guaranteed 9.
- Four contests is a small sample. Even a perfect 20 out of 20 could only show "at least about 8.4 in 10".
- The fix-check (condition 5) proves the test hits the cause it names. It does **not** tell real bugs from rejected
  ones: the fix made the test fail for 16 of 19 claims that were never paid, too.
- Condition 6 says "direct finding" but is measured today as "written by the first reviewer". That is a fact about our
  pipeline, not about the evidence, and it rests on 7 cases.

**Biggest lever for more bugs in CERTAIN.** 13 of the 19 real bugs we left out had a test that only showed a revert or
a changed state, with no amount. A required "assert the harm" step during the hunt (state the money lost or locked, and
show nothing public can undo a lock) costs about 70-120k tokens a run. Most of those 13 could then qualify.

**Status.** The rule is written as candidate RC-20261210-certain-evidence and queued behind the judge-reasons candidate.
It is not registered and changes nothing tonight. It will be tested, under the condition already fixed in
rule_candidate.py, on the first unseen graded run after it is registered.
