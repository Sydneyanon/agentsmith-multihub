# AgentSmith Brain: daily run 2 (2026-12-04)

**Outcome.** No action: no kind of bug has enough evidence to justify building an improvement. The Library has 0 real before-and-after pairs; each kind needs at least 3.

Code: commit `aaaaaaa` (previous run: `bbbbbbb`).

## What was new

- Code: changed since the last run.
- Library sources and rules: unchanged.
- Library entries: 0 added, 0 removed.
- Candidates whose stage changed: none.
- Understanding levels changed: none.
- The Library now holds 1072 entries: 0 real before-and-after pairs and 10 practice pairs written by us. 4 code versions could be studied.

## Engines

Engines that executed this run: **2 of 5**. An engine counts as executed on a version only when it ran or declined there with its own reason; "not run" is never counted.

| engine | ran on | declined on | not run |
|---|---|---|---|
| Structural Analysis | 4 of 4 | 0 | 0 |
| Slither | 2 of 4 | 1 | 1: tools image not verified |
| Weirdness | 0 of 4 | 0 | 4: not part of the cycle yet (added in stage 2) |
| APEX | 0 of 4 | 0 | 4: not part of the cycle yet (added in stage 6, measurement only) |
| Foundry | 0 of 4 | 0 | 4: not part of the cycle yet (added in stage 6, sandbox only) |

## What the engines caught

"Caught" means the engine flagged a vulnerable version: labelled development files and our practice pairs. There are no real before-and-after pairs yet, so these counts say nothing about false alarms on real fixed code.

| kind of bug | level | versions studied | Structural caught | Slither caught |
|---|---|---|---|---|
| arithmetic | insufficient evidence | 16 | 0 of 16 | 0 of 15 |
| reentrancy | insufficient evidence | 33 | 26 of 33 | 30 of 30 |

## Candidates

- C-H2-STATE-2: qualified-for-real-code-measurement. Next: a preregistered measurement on a development-pool repository.

## Decisions

- P-LIB-01-arithmetic (arithmetic): not ready. Next: intake: seek arithmetic pairs.

## What this report does not say

- Practice pairs are written by us; they never count as real evidence.
- No false-alarm rate is stated for any engine: that needs at least 30 safe real examples from 10 independent projects.
- Nothing here changes a production engine, promotes anything or runs on a live chain.
- This report is generated from the run's records by fixed templates, not by an AI.
