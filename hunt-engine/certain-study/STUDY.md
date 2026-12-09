# CERTAIN by evidence: study on the four graded runs (9 Dec 2026)

TSK, 9 Dec 2026: "We really do need to figure out how to nail certain bugs with the certain label." Built from committed
files only (grade files, sealed claims and tests, committed gate verdicts); no judged result opened beyond what the grade
files record. **Everything here is fitted on Cap, MANTRA, K2 and Monetrix. It proves nothing until an unseen graded run.**

## Data (`claims-table.json`, `build_table.py`)
128 claims, one row each: Cap 36 (10 matched), MANTRA 33 (17), K2 20 (10), Monetrix 39 (0). 37 matched claims, 34
distinct judged bugs, 16 Highs. Each row: claim text, test, reviewer and model, judge verdicts (gate v1/v2 for Cap,
MANTRA, Monetrix; v3 rounds and v4 re-rulings for K2), match, severity, finders. Payout uses each grade's own formula
(all matched: Cap $13,114, MANTRA $7,176, K2 $5,417, Monetrix $0). Non-claims the grades tie to judged bugs (K2 drops
B-S05/H-02, C-S09/H-03, H-17, M-07, M-19; notes H-14, H-18; Cap D-S11/M-05) are listed as coverage denominators; none
had a test, so none can be CERTAIN under any evidence rule.

## Part 1. Features and how they were measured
- **Mechanical** (`mech_features.py`, from the sealed test code): assert count, expectRevert / is_err use, storage
  cheats, mocks in the test, admin pranks, console logs, long time warps, "mock only" / "attempt" tests.
- **Blind readers** (`prompts/blind-reader.md`; `readers/*.opus.json`, `readers/*.fable.json`): one Opus and one Fable
  reader per claim, given the claims without tier, verdicts or outcome, the tests and the code clone. They recorded
  unmodified code, public entry points, privileged actor, stand-in state, in-scope mock, outside mocks and their fidelity,
  what the test asserts, harm size and recoverability, preconditions, realistic setup, intended/known with the same root
  cause (K2: V12-listed), bug class, test strength, and a hostile **refuter** step (the one unrealistic assumption).
- **Root-cause grouping** (`readers/clusters.*.json`): two blind readers grouped claims by shared root cause, to count
  how many reviewers found the same thing.
- **Fix-check, run for real** (`fixcheck/*.json`, diffs in `fixcheck/diffs/`): 31 claims sampled by seed (Cap 4+4, MANTRA
  4+4, K2 4+4 matched+unmatched, Monetrix 7). An Opus agent replayed each test on the clean clone, wrote a minimal fix of
  the stated root cause in in-scope source, reran, and undid it.

**Reader agreement (Cohen's kappa, Opus vs Fable, 128 claims):** harm asserted 0.87, stand-in state 0.83, harm
recoverable 0.82, bug class 0.80, harm size 0.79, outside-mock fidelity 0.79, privileged actor 0.68, preconditions public
0.68, refuter confidence 0.71, unrealistic setup 0.55, intended/known 0.51, test strength 0.40, public entry 0.27
(different reading of mock-forced state), unmodified code 0.0 (99% agree; almost no variation).

## Part 2. What separates matched from unmatched
Base rate 37/128 = 0.29. One feature alone (precision, 95% interval, judged bugs kept, payout share):

| Feature (both readers agree unless noted) | Claims | Precision | 95% CI | Bugs (H) | Payout |
|---|---|---|---|---|---|
| Either gate judge VALID (opinion) | 22 | 0.86 | 0.67-0.95 | 18 (8) | 67% |
| Both gate judges VALID (today's CERTAIN core) | 11 | 0.82 | 0.52-0.95 | 8 (6) | 17% |
| Sure tier (reviewer's own) | 11 | 0.82 | 0.52-0.95 | 8 (5) | 15% |
| Refuter found no flaw (either reader) | 7 | 0.86 | 0.49-0.97 | 6 (3) | 27% |
| Test asserts a numeric loss | 29 | 0.59 | 0.41-0.74 | 16 (10) | 25% |
| Harm material or larger | 33 | 0.58 | 0.41-0.73 | 19 (10) | 48% |
| Asserts numeric loss or accounting error | 57 | 0.42 | 0.30-0.55 | 23 (12) | 80% |
| Actor holds no privileged role | 77 | 0.40 | 0.30-0.51 | 29 (15) | 78% |
| Found by 2+ reviewers | 23 | 0.13 | 0.05-0.32 | 2 (1) | 7% |
| No in-scope mock / realistic setup / public entry | 89 / 92 / 111 | 0.28 / 0.26 / 0.29 | | | |

Plain reading: no single evidence feature comes near 0.9. What helps most: the test **asserts a number** (loss or
wrong accounting) and **no privileged role** acts. What does not help: mock and setup hygiene alone, the refuter (both
readers named a "concrete flaw" for nearly every claim, real or not: Opus 125/128, Fable 122/128), and re-finding by
several reviewers (re-found claims were mostly chain restatements, and Monetrix produced most of them).

**Fix-check (31 claims):** flips 28 (12 of 12 matched, 16 of 19 unmatched), still passes 1 (MANTRA C-08, unmatched), no
fix writable 2 (Cap D-04, Monetrix A-C17, both unmatched). Every test replayed. So the tests do hit their stated root
cause almost always; the fix-check checks the test, **not whether the root cause is a bug a judge pays**. It does not
discriminate (unmatched flip rate 0.84).

**Rule search (`analyse.py`):** all conjunctions of up to 4 evidence features (no judge verdicts), leave one contest out
(fit on three, test on the fourth, four ways). The search finds thousands of rules at 0.9 on three contests, and they
do not hold on the fourth:

| Selection on the three training contests | Held-out claims | Matched | Precision (95% CI) | Bugs (H) |
|---|---|---|---|---|
| most bugs, >= 4 claims | 22 | 14 | 0.64 (0.43-0.80) | 14 (6) |
| most bugs, >= 8 claims | 13 | 5 | 0.38 (0.18-0.64) | 5 (0) |
| best lower bound, >= 8 claims | 3 | 3 | 1.00 (0.44-1.00) | 3 (0) |
| best lower bound, <= 3 conditions | 8 | 6 | 0.75 (0.41-0.93) | 6 (3) |
| most bugs, judge verdicts allowed | 11 | 4 | 0.36 (0.15-0.65) | 4 (0) |

**Null result, stated plainly:** no rule chosen by the search reached 0.9 out of sample. With four contests (one with no
matched claim, three with memory risk) the sample cannot certify 0.9: even 20 of 20 right gives a 95% lower bound of
0.84.

**The rule we propose (chosen by meaning after seeing all four, so fitted):** E1 replays on unmodified code, E2 no
privileged actor, E3 test asserts a numeric loss or accounting error, E4 not dust, E6 a direct first-pass claim, not a
chain-step claim, E7 not a same-root known issue by both readers (E5 fix-check recorded):

| Contest | CERTAIN | Right | Judged bugs (Highs) | Payout share | Today (both judges VALID) |
|---|---|---|---|---|---|
| Cap | 6 | 5 | 5 (0): M-02, M-06, M-07, M-08, M-10 | 74% ($9,752) | 1 claim, 1 right, 6% |
| MANTRA | 10 | 10 | 10 (7) | 59% ($4,204) | 9 claims, 8 right, 47% |
| K2 | 4 | 3 | 3 (2): H-04, H-05, M-35 | 8% ($408) | 0 claims |
| Monetrix | 0 | - | - | - | 1 claim, 0 right (A-C02) |
| **All** | **20** | **18 (0.90, CI 0.70-0.97)** | **18 (9)** | **56% ($14,364)** | 11 claims, 9 right, 16% |

Wrong ones: Cap A-C16 (burning the whole supply: both refuters said unreachable, high confidence), K2 A-09 (reserves
minus the deficit twice: both refuters said dust). Adding "no refuter objection at high confidence" gives 16 of 16, but
K2 drops to 1 bug. Without E6 (direct claims only) it is 21 of 28 (0.75): 5 of the 7 extra wrong ones are chain-step claims.
E5 was run on 9 of the 20 (all flipped); the table assumes the other 11 would flip (rate seen: 28 of 31).

## Where CERTAIN loses bugs, and what would raise coverage
Of the 19 matched claims outside the proposed CERTAIN, 13 fail because the test shows only a revert, a flag or a state
difference (Cap M-03, M-01, M-04 x2; MANTRA H-07, H-11, M-09, H-03, H-04; K2 H-12, M-32, M-23, M-02; four of these
also need a privileged role), 2 more because a privileged role acts (K2 H-15, M-39), 3 are chain-step claims (Cap D-03,
MANTRA C-01, C-02; their bugs except MANTRA H-12 and M-13 are also carried by first-pass claims), and 1 is K2 A-06 (H-13),
which both readers called the README's self-liquidation known issue (the same misreading the K2 judges made).

**The step that would raise coverage most: a mandatory "assert the harm" round during the hunt**, before the gate:
for every claim whose test asserts only a revert or a state difference, the author adds (a) the amount lost or locked as
an assertion and (b) for a denial, that no public call unblocks it (permanence). This is the v3 strengthening round
moved earlier and made unconditional. K2's round cost 41k tokens for 9 claims (authors still had context); for 15-25
claims a run, about **70-120k tokens**. Second: reach stand-in states (oracle admin override, mock middleware coverage)
through real calls or a fork of deployed state in live mode: about 30-60k tokens per claim, worth it only for claims
that pass E2-E4. Readers add about 4k tokens per claim per model (160-320k for 20-40 claims); fix-check about 11k per
E1-E4 claim (55-130k a run). The readers can replace the two gate judges' first ruling (440k on K2), so the net cost
can be near zero.

## What the sample can and cannot support
- Four contests; three with memory risk (judging before the models' cutoff); one (Monetrix) with no matched claim.
- Proposed CERTAIN: 18/20, 95% interval 0.70-0.97. Leave-one-contest-out search: 0.36-0.75. The honest expectation on
  a new contest is **somewhere between 0.7 and 0.9**, not a proven 0.9.
- E6 ("first-pass reviewer") stands in for "direct claim" in today's pipeline; it is a property of how the claim was
  produced, not of its evidence. Its effect rests on 7 unmatched claims.
- The readers are models too. Their agreement is high on what the test asserts (0.87) and lower on "known issue" (0.51)
  and "privileged actor" (0.68), the two places where opinion comes back in.

Files: `claims-table.json` (rows), `claims-table-with-features.json` (rows plus every feature), `results.json`
(agreement, single features, rule search, leave-one-out), `fixed-rules.json`, `readers/`, `fixcheck/`, `prompts/`,
`fixcheck-sample.json`. Reproduce: `python3 hunt-engine/certain-study/build_table.py && python3
hunt-engine/certain-study/mech_features.py && python3 hunt-engine/certain-study/analyse.py && python3
hunt-engine/certain-study/fixed_rules.py` (run from the repo root; the last two need the hunt-engine/certain-study folder on the path, as they do when run as files).
