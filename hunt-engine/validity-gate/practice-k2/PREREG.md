# Validity gate v3, practice K2 (Code4rena 2026-04-k2, Soroban): pre-registration

Written and committed while the first-pass reviewer is still running: no claim of this run exists yet, and no judged
result has been opened. Rules: `VALIDITY-GATE.md` Version 3, `DROP-RULE.md` Version 3 with its addendum (rules v4).

## Claims gated
Every claim of the run (first pass A, chain B, chain C), sure tier and judge's-call tier alike (v3 rule 1). Items that
ended untested after a recorded attempt are LEADS and are not gated. Only claims whose proof the orchestrator re-ran
and saw pass are gated; a claim whose proof does not replay for the orchestrator goes to LEADS ("proof did not replay").

## Judges
Two blind judges, one Opus (`model: opus`) and one Fable (`model: fable`), passed explicitly. Each sees only a kit:
the claim JSON, its test file(s), the orchestrator's replay log, the code (contracts/, tests/, the built harness),
the contest README, the known-issue sources the README names (README "Publicly known issues", the three
`K2-V12-*.md` files, `4naly3er-report.md`, the two prior audits as text) and the judging rules
(`rules/code4rena-2026-04-k2.md`, pasted in full). No internet, nothing under the repo, no grade, no labels, no other
judge's output. Each lists every file it opened. Each returns, per claim: checks 1 to 4 PASS/FAIL with evidence,
check 5 VALID / INVALID / CANNOT TELL with severity, rule and code line, `severity_borderline` (true if validity as H/M
rests on a Medium-vs-QA judgment), `sources_not_checked` (known-issue sources it could not check for this claim), and,
when not VALID, `evidence_ask` (one line a test can satisfy) or `no_test_can_change` with the quoted rule.
The V12 files are about 125k lines: a judge checks them by searching for the function names and behaviour of the claim
and quotes what it found (or "no match"); that counts as read.

## Strengthening round (v3 rule 2), once
For every claim where at least one judge did not say VALID and named an `evidence_ask`: the claim's author (the same
reviewer agent, continued, or a fresh agent with the same instructions if it cannot be continued) gets one round to add
only that evidence to the test (new assertion, account, real dependency, measured number). Claim text, severity and
argument may not change. The orchestrator re-runs the strengthened test and keeps the diff. The same two judges (the
same agents, continued) re-rule on those claims, seeing their own first verdict and the diff. A judge whose ask was not
met keeps its verdict unless the diff convinces it. Everything goes to `strengthening.json`.

## Lists (v3 rule 4), computed by the orchestrator from the verdicts after the round
Precedent check: OFF for this run (brief: it was measured at chance level). Every claim carries
`"precedents": "skipped: precedent check off for this run"`.
- CERTAIN: proof replays (orchestrator), both judges VALID after the round, neither judge marks check 1, 2 or 3 FAIL,
  no `sources_not_checked`, neither judge sets `severity_borderline`, and it is the kept claim of its root cause
  (not named by either judge as a duplicate of another claim with a stronger proof; ties: the earlier id is kept).
- PROBABLE: exactly one judge VALID after the round; or both VALID but failing any other CERTAIN condition. Each entry
  carries the single stated doubt in one line.
- LEADS: both judges not VALID after the round; claims whose proof did not replay for the orchestrator; untested items
  with a recorded attempt (DROP-RULE v3).
The same lists are also computed from the verdicts BEFORE the round and reported side by side.

## Grading (after the seal only)
A claim matches a judged High/Medium only on the same root cause (by hand, one-line reason per match). Sub-scope rule
(parent session, recorded in `rust-track/runs/k2/SELECTION.json` before the hunt): a judged bug is in scope if any file its
report cites as the root cause is in kinetic-router, a-token or debt-token, decided by file path only; others are listed
separately (count and severity) and never counted as misses. Payout: Code4rena formula (High 10 / Medium 3 x 0.9^(n-1),
split equally among n finders, we are one extra finder on each matched bug; pool shared over the FULL judged set),
HM pool $120,000 (README "up to"), via `rust-track/tools/payout.py`.
Reported per list (CERTAIN, PROBABLE, LEADS, all claims): claims, matched, precision, judged bugs caught, Highs caught,
estimated payout. v3 promotion check on this run: CERTAIN precision >= 0.9; CERTAIN + PROBABLE keep >= 80% of the
matched payout of all claims with no judged High lost.
