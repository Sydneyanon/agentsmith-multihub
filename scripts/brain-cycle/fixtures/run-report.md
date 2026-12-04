# AgentSmith Brain: daily run 2 (2026-12-04)

**1. Outcome.** Engines executed this run: 3 of 5. Investigation is not built yet (stage 3): no weakness is under investigation and the Brain has proposed no improvement. No improvement can be called successful: the Library has 0 real before-and-after pairs, and each kind of bug needs at least 3.

Code: commit `aaaaaaa` (previous run: `bbbbbbb`).

### What was new

- Code: changed since the last run.
- Library sources, rules and engines: unchanged.
- Library entries: 0 added, 0 removed.
- Candidates whose stage changed: none.
- Understanding levels changed: none.
- The Library now holds 5 entries: 0 real before-and-after pairs and 10 practice pairs written by us. Of 5 entries, 4 store code: 4 hold one version and 0 hold two (vulnerable and fixed), so 4 code versions were studied. The other entry stores no code.

## 2. Investigation

- Not built yet (stage 3). No weakness is under investigation and no diagnostic ran. The engine counts in section 8 are evidence collected, not a diagnosis.

## 3. Hypotheses

- Not built yet (stage 3). None generated, refuted or withdrawn.

## 4. Proposals

- Engine-improvement proposals from the Brain: not built yet (stage 4). None awaits your decision.
- Your decisions since the last run: none recorded (the decision record is built at stage 4).
- The Library's existing proposal list (phase 1 rule, unchanged):
  - P-LIB-01-arithmetic (arithmetic): not ready. Next: intake: seek arithmetic pairs.

## 5. Builds

- Building on your authorisation: not built yet (stage 4). No build is in progress.
- Forge candidates already on record:
  - C-H2-STATE-2: qualified-for-real-code-measurement. Next: a preregistered measurement on a development-pool repository.

## 6. Grading

- Not built yet (stage 5). No result has been graded. When grading exists, every grade will say "auditable restriction, not isolated" until a separate grading environment is built and verified.

## 7. Promotion

- Awaiting your promotion approval: none.
- Promoted this run: none. Nothing is ever promoted automatically.

## 8. Engines

Engines that executed this run: **3 of 5**. An engine counts as executed on an entry only when it ran there or declined with its own reason; "not run" is never counted.

| engine | executed on | ran | declined | not run | failed |
|---|---|---|---|---|---|
| Structural Analysis | 4 of 5 entries | 4 | 0 | 1: the entry stores no source code | 0 |
| Slither | 3 of 5 entries | 2 | 1: compile_failed | 1: the entry stores no source code; 1: the tools image is not verified | 0 |
| Weirdness | 4 of 5 entries | 4 | 0 | 1: the entry stores no source code | 0 |
| APEX | 0 of 5 entries | 0 | 0 | 5: not enabled yet | 0 |
| Foundry | 0 of 5 entries | 0 | 0 | 5: not enabled yet | 0 |

Entries and code versions are different counts. "Executed on" counts Library entries; the other columns count results, one per code version, or one for an entry that stores no code. Of 5 entries, 4 store code: 4 hold one version and 0 hold two (vulnerable and fixed), so 4 code versions were studied. The other entry stores no code.
APEX did not run: it is not enabled in the cycle (stage 6, measurement only). No APEX process was started.
Foundry did not run: it is not enabled in the cycle (stage 6, sandbox only). No Foundry process was started.
Weirdness raises questions from its rules, for development only. A Weirdness flag is not a detected or reproduced vulnerability: reproduction is a separate standard (a Foundry test that demonstrates the issue), and Foundry is not enabled in the cycle.

Provenance: all 25 engine results passed the checks (engine and tool versions, input hash, configuration hash, outcome, output hash).

Slither detectors that fired but map to no kind of bug, by the entry's kind (number of code versions). Counted only: what they mean is a stage 3 question.

| kind of bug | detectors not mapped (versions) |
|---|---|
| reentrancy | timestamp 3, calls-loop 1 |

What Structural and Slither caught. "Caught" means the engine flagged a vulnerable version: labelled development files and our practice pairs.

| kind of bug | level | versions studied | Structural caught | Slither caught |
|---|---|---|---|---|
| arithmetic | insufficient evidence | 16 | 0 of 16 | 0 of 15 |
| reentrancy | insufficient evidence | 33 | 26 of 33 | 30 of 30 |

## 9. What the Brain cannot yet claim

- No improvement can be called successful: the Library has 0 real before-and-after pairs; each kind of bug needs at least 3.
- Practice pairs are written by us; they never count as real evidence. There are no real before-and-after pairs, so nothing here measures false alarms on real fixed code.
- No false-alarm rate is stated for any engine: that needs at least 30 safe real examples from 10 independent projects.
- Raw engine output is kept but no rule reads it yet (stage 3).
- Nothing here changes a production engine, promotes anything or runs on a live chain.
- This report is generated from the run's records by fixed templates, not by an AI.
