# Validity gate, Version 5 candidate: CERTAIN by evidence (RC-20261210-certain-evidence)

CANDIDATE, NOT CURRENT. QUEUED (not registered): the candidate slot holds RC-20261209-judge-reasons. When the slot is
free it is registered with `python3 hunt-engine/tools/rule_candidate.py register
hunt-engine/rule-proposals/RC-20261210-certain-evidence/PROPOSAL.json`. Everything in VALIDITY-GATE.md Version 4 holds
except the list definitions below, which replace v4 Rule 5. Source and numbers: `hunt-engine/certain-study/STUDY.md`.

## Why
Under v3 and v4 CERTAIN needs both judges VALID. On the four graded runs that held 11 claims (9 matched, 82%) and
**no claim at all** on K2, where the hunt found 10 judged bugs. CERTAIN should rest on evidence a third party can check
by reading the test and re-running it, not on whether two judges were persuaded.

## CERTAIN (all five, each recorded per claim with its evidence)
- **E1 Replays on unmodified code.** The proof test passes on the scope commit with no in-scope file edited (`git diff
  --stat <scope commit> -- <in-scope paths>` is empty; test, mocks of OUTSIDE systems and test-crate glue allowed).
- **E2 Ordinary attacker.** No privileged role acts in the harm path (admin, owner, operator, keeper, guardian,
  whitelisted handler, pool/oracle admin). Normal deployment configuration in setUp is allowed. Two blind readers (one
  Opus, one Fable) both say `actor_unprivileged: yes`.
- **E3 Harm asserted as a number.** The test asserts (not logs) a party's loss of funds or a wrong core accounting
  quantity (debt, shares, supply, index, health factor, reserves, fee) as a number or numeric inequality. A revert, a
  flag or a state difference alone is not enough. Both readers say `harm_assert` is `loss-numeric` or
  `accounting-numeric`.
- **E4 Not dust.** Both readers size the asserted harm above dust (more than 0.01% of the affected position or a few
  base units per transaction, or shown to scale).
- **E5 The fix flips the test.** The smallest fix of the stated root cause in in-scope source makes the test fail at
  its harm assertion (`fix-check`, below). A test that still passes with the root cause fixed shows something else.

An **eligibility note** (V12/bot listed, live-code exception) is shown next to a CERTAIN claim; it no longer keeps a
claim out of CERTAIN (K2 paid four V12-listed bugs; Monetrix A-C02 would not have met E2 or E3 anyway). A judge's or
reader's **same-root known-issue quote** (VALIDITY-GATE v4 Rule 1) still removes a claim from CERTAIN.

## PROBABLE
Not CERTAIN, and either (a) one gate judge VALID (non-borderline), or (b) E1, E2 and E5 hold and the test asserts a
permanent denial (revert) with the amount locked stated in the claim, or (c) E1-E4 hold but E5 was not run or could not
be written. One stated doubt per entry: the first unmet E-condition.

## LEADS
Everything else seen and not dropped (as v4).

## Procedure the worker runs (after the seal of the claims, before the lists)
1. Replay (E1): the run's replay log; plus `git -C <clone> diff --stat <scope commit> -- <in-scope dirs>` must be empty.
2. Blind readers (E2-E4): `hunt-engine/certain-study/prompts/blind-reader.md` with the run's packet
   (`certain-study/build_blind_inputs.py` pattern: claims without tier, judge verdicts or lists; the tests; the clone).
   One Opus and one Fable, model passed explicitly, never shown the gate verdicts. A condition holds only when **both**
   readers say so. Record both files in the seal.
3. Fix-check (E5): `hunt-engine/certain-study/prompts/fix-check.md`, one Opus agent, for every claim that passed
   E1-E4 (not for all claims: about 5-12 per run). It writes the minimal fix, reruns the single test, records
   flips / still-passes / breaks-setup / no-fix-writable, and undoes the change (`git status` clean). Only "flips" passes E5.
4. Refuter: the readers' refuter fields are recorded and shown to TSK as the strongest objection; they decide nothing
   (in the study every reader named a flaw for nearly every claim, matched or not).
5. Reviewer agreement (how many reviewers found the same root cause, from the two readers' root-cause grouping) is
   recorded and shown; it decides nothing (in the study re-found claims were mostly chain restatements, 3 of 23 matched).
Sort script: `hunt-engine/certain-study/lists_v5.py` (reads the two reader files and the fix-check file).

## Test condition
Exactly the condition fixed in `tools/rule_candidate.py` (copied, not rewritten): see PROPOSAL.json `condition`.
