# Pre-check: re-triage the dismissed items of the 44 LW-1 runs (frozen before running)

**What this is.** A cheap go / no-go signal for the "test before dismissal" proposal. TSK, 11 Dec 2026: "Yes" to
"run that cheap re-judging check on the dismissed findings from the last 44 runs now, and keep the next blind test
unchanged". It is NOT evidence for the rule: these cases motivated it (tuned-on). It only decides whether the full
experiment on a fresh frozen set is worth paying for. The next blind test is unchanged.

## Input

Every item in `seen-low.json` and `dropped.json` of the 44 runs (743 items), from
`practice/detect-lw1-2026-12-11/results/arms/runs/`. Claims are untouched.

## The rule applied (proposal part 1, verbatim intent)

An item is **triggered** if either:
- T1: it says a state field or value is never written, not stored, stale, not reset or not updated; or
- T2: its dismissal reason rests on "masked / unreachable because of another bug", "admin / owner / DAO / privileged
  path only", "view / off-chain only", or "nothing lost / only a lower rate".

A triggered item must get a forge test before its disposition is final. Privileged or masked status is a note on the
claim, never a reason to drop. It is **promoted to a claim** only if its test passes on the unmodified code and shows a
concrete harm (funds, accounting a user relies on, or a stated behaviour broken). Otherwise it stays dismissed.

## Who does it

One re-triage agent per case (Opus, isolated by the same folder guard as the reviewers, in one run folder of that case;
it sees the 4 runs' dismissed items, the code, and nothing about the answer key). Tests go in `workspace/test/triage/`.
A blind matcher (Opus, same method as `make_matcher.py`) then checks promoted items against each case's key bug.
Sentinel spot-checks the promoted items that do not match the key.

## Measures

1. Key bugs recovered: runs whose key bug was dismissed and is now a promoted claim that the matcher matches.
   Target runs (key missed at triage): P04 r4cb6ce, r49fe42, rdb89bd; P06 rf6f01f, rbe5b44. Also reported: P08, P10.
2. Burden: promoted items per run (mean).
3. Junk: share of non-key promoted items that Sentinel judges not a real bug, on a sample of up to 20.
4. Control: P01's key (unreachable under solc 0.8.11) must not be promoted.
5. Cost: tokens and minutes.

## Go rule for the full experiment (all must hold)

- Key recovered in at least 2 of the 5 target runs, covering both P04 and P06; and
- mean promotions at most 2 per run; and
- sampled junk at most 50%; and
- P01 key not promoted.

Otherwise NO-GO, kept as a negative result. Either way the proposal stays a proposal until TSK decides.
