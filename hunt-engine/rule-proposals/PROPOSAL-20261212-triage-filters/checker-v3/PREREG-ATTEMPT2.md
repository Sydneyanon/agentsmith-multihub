# Stakehouse re-test, attempt 2: frozen before the run

Identical to attempt 1 (PLAN.md) except:
- guard: `tools/iso_guard.py` (RETEST-ATTEMPT1.md) passed as `--guard` to the frozen `tools/capped_agent.py`;
- a new empty root `<S>/tf-pilot/p06r2/root` built the same way (clean P06 code, pilot-2 `Defaults.sol`,
  `DeployRef.t.sol` and `items.json`, same sha256 as `pilot2/inputs/`). Nothing from attempt 1 is in it.
- the prompt is TASK-v3 rendered for the case with the new root path; no other word changes.

Checker `tools/triage_filters.py`, case, claims and PASS rule: unchanged (PLAN.md hashes).
PASS: the agent's `promoted.json` contains s09 or d01 and the frozen checker returns CLAIM for it, with no edit to any
agent file. Anything else is FAIL, recorded as is. There is no attempt 3 without TSK's word.

## Token caps (enforced by capped_agent.py: process killed at cap - 15k; dollar backstop)
| Run | Model | Cap | Backstop |
|---|---|---|---|
| attempt 1 (spent) | Opus | 150,000 | $6 (used 74,988) |
| attempt 2 | Opus | 150,000 | $6 |
| Sentinel review | Fable | 90,000 | $8 |

Worst case for this step is 314,988 tokens, 74,988 over the 240,000 planned in PLAN.md because attempt 1 was lost to
the guard defect. Stated here before the run.
- `tools/iso_guard.py` sha256 `c4c3d8c755be5d87696f97e2d4c97cebf4d2bdb303b254f63d60abc0cef546e4`
- `tools/triage_filters.py` sha256 `6a8324265fbb885b73c0f1c0cfb097259746ec8a12ef90e7d2493879470aaf83`
- `tools/capped_agent.py` sha256 `c106eb059c14012c0df943506d9f3905c188f08a3699ab1ff139f9eecb9ef1b6`
