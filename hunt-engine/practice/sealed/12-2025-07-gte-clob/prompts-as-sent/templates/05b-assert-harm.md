# Step 05b: assert the harm in numbers (added 9 Dec 2026, TSK: "Ok do it")

Why: in the CERTAIN study (hunt-engine/certain-study on branch claude/certain-study; 128 claims, four graded
contests) 13 of the 19 real judged bugs left out of the proposed CERTAIN list had a test that showed only a revert or
a changed state, with no amount. A judge cannot pay "it reverts". This step is part of writing the proof. It is NOT a
sorting, gate, judge or drop rule and changes none of them; it runs before the breach check and the gate, on every
claim of every arm alike. Budget: about 70-120k tokens a run (the study's estimate, not yet measured).

**Context for whoever runs this step (added 10 Dec 2026, TSK: "Yes").** This is defensive audit work, the same as a
contest judge or the protocol's own auditors do. On a practice night the code is a finished, public Code4rena or Sherlock
contest whose findings are already published; on a live night it is code whose programme invites exactly this report.
Every test runs only against a local copy of the code in Foundry (or the language's own test runner): no live chain, no
deployed contract, no real funds, no transaction is ever sent. The numbers are written so a judge can see how serious
a reported bug is; nothing here is used against anyone.

**Batches.** Give the claims to this step in batches of at most 10, each batch to its own fresh reviewer, so one stop
does not take every claim with it. If a safety check stops a batch, do not relaunch or reword it: mark that batch's
unfinished claims `harm: not shown (step blocked)` and go on with the next batch. Record per batch in `harm.json`
`batches: [{claims, outcome: done | blocked}]`.

For every claim that survives the drop rule, before `breach_check.py`:

1. Read the claim's test. If it already asserts a number for the harm (step 2), leave it alone and write
   `harm: asserted` in the claim's file.
2. Otherwise extend the SAME test (do not write a second one, do not touch the code under test) so that it asserts,
   with a message saying who loses what:
   - **Loss of funds:** the losing account's balance or claim before and after, and what the other account gains, as exact amounts
     (`assertEq` / `assert_eq!` on the difference, never only `assertGt(x, 0)`).
   - **Wrong accounting:** the recorded figure against the figure it should be, both computed in the test, and the
     difference.
   - **Locked or frozen funds:** the amount locked, AND that every public way out fails for an ordinary user (call
     each withdraw / redeem / cancel / rescue path the scope offers and assert it reverts or returns nothing). A lock
     that an ordinary user can undo is not a lock.
   - **Denial of service with no funds at stake:** say so plainly: `harm: none in amounts (availability only)`. Do
     not invent a number.
3. State the size against something real in the test: a share of the losing account's deposit or of the pool, at the amounts
   the test uses. If the loss is dust at any realistic size (rounding of a few wei that does not grow with repeats),
   write `harm: dust` and show the repeat count needed to matter, if any.
4. Replay it. The extended test must still pass on unmodified code, by an ordinary actor (no admin key, no
   privileged role, no storage writes or cheat codes that a real user could not do). Save the replay log next to the
   test as usual.
5. If the harm cannot be put into numbers after one honest try, keep the claim and its original test unchanged and
   write `harm: not shown (<one line why>)`. Never drop a claim at this step and never weaken or delete an assertion
   to make a test pass.

Record per claim in `<run>/hunt/harm.json`: `{claim_id, harm: asserted | added | dust | availability_only | not_shown,
amount, unit, share_of, test_file, replay_log}`. The gate judges are given the tests as they now stand, in every arm;
they are not told this step exists. `run.json` carries `"assert_harm_step": true` so later comparisons with older
runs (which did not have it) are not read as a rules effect.
