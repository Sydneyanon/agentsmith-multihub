# CHECKLIST-PILOT result

Pilot of checklist-v0 (arm B) against no checklist (arm A), graded with the frozen `scripts/grade.py` and `scripts/poc_run.py`
exactly as pre-registered in `prereg.md` (commit 71152a4). The raw frozen output is `result.json`, and nothing in it was edited.

## Scope: 15 of 20 picks (usage stop rule)

Each attempt used about 77k–129k tokens. The 30 attempts for picks 1–15 used about 2.97M tokens in total. Under the
pre-registered usage stop rule (§3: about 3M, complete pairs only), picks 16–20 were not dispatched.

- **Pairs:** the result covers 15 complete pairs.
- **How the grader counts picks 16–20:** it reports all 20 picks, and counts each of 16–20 as unanswered in both arms. In the
  McNemar table those 5 appear under "neither". This adds nothing to the discordant counts b and c, so the p-value is the same as
  for 15 pairs. Catch rates below use 15 as the denominator.
- **How the 30 attempts were run:** each was a fresh sub-agent dispatched from the main session, with the frozen dispatch prompt,
  at most 4 at a time, picks in order, and arms in each pick's stated order. The pilot agent itself had no tool for starting
  sub-agents, which is why the main session ran them.
- **How the answers were saved:** each answer was saved as received under `raw/answers/` (the harness's indentation was
  removed). The agents' tests are in `raw/poc-src/`.

## Headline (pre-registered metric)

| | arm A (no checklist) | arm B (checklist-v0) |
|---|---|---|
| catches (location AND class) | **3/15** | **5/15** |
| location match only | 7/15 | 5/15 |
| class match only | 7/15 | 8/15 |
| false claims (match no known finding) | 3 | 4 |
| PoC present / compiled / passed | 15 / 15 / 14 | 15 / 15 / 15 |
| catch with passing PoC | 2 | 5 |

**Paired McNemar test (exact, two-sided):**
- A only: 2.
- B only: 4.
- Both: 1.
- Neither: 8 of the 15 complete pairs (the grader's 13 includes the 5 picks that were not run).
- **p = 0.6875: no detectable difference.** As the pre-registration stated, the pilot is underpowered. Only an effect of 6–0 or
  larger could have reached p < 0.05.

## What the numbers show (descriptive; not pre-registered tests)

- **The checklist did not help find the right place.**
  - Arm A matched the reported location 7 times and arm B 5 times.
  - B's extra catches (picks 5, 6, 14) are cases where both arms named the same location. B chose a class in the finding's
    accepted set, and A chose `other` or a class outside the set.
  - So on this sample, the checklist's measured gain comes from how answers are labelled, not from finding more bugs.
- **On picks 2, 12 and 13, A found the finding's location and B did not.** B chose a different bug in the same file.
- **The two arms often reached the same conclusion.**
  - On 8 of the 15 picks, A and B reported the same function.
  - On picks 9, 11 and 15, both arms reported the same bug, and it matches no known finding.
- **The PoC pass rate is high: 29 of 30.** Some of these tests prove less than the answer claims.
  - For example, both answers on pick 15 work out the fee formula inside the test rather than calling the lending code.
  - So "PoC passed" means the test runs green offline, not that the exploit is confirmed. A PoC review was not part of the
    pre-registration.

## Blinding and leakage, as reported in the answers

- **Recall of the original code.** Several answers say they recall "upstream" code, for example 05-A, 09-A, 09-B, 13-A and
  15-B. The model recognises these public 2021–22 projects, which is the leakage limit stated in prereg §7.
- **No sign of reading outside the work directory.** No answer refers to files outside its work dir, or to DEV-LIB, Phase B or
  the other arm.

## Conclusion

**FAIL, as the pre-registration defines it.**
- On 15 pairs, checklist-v0 did not detectably change the catch rate: 3/15 without it and 5/15 with it, p = 0.69.
- Its apparent benefit sits in class labelling, not in locating bugs.
- The proof-writer alone, with no checklist, caught 3/15 of these real contest findings at the right place and class, and
  matched the location 7/15 times. That is a different unit from Phase B's 8/186 for the existing engines, so the two numbers
  can't be compared directly.

This result is kept unchanged. Any change to the checklist becomes v1 and a new experiment.
