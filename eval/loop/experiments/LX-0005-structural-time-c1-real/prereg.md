# LX-0005: structural-time/c1 on real audited contracts, with harmless controls and a text-search null

Registered 2026-12-04, before grading. This file is never edited after it is pushed. Amendments and the result are new files in this folder.

## 1. Why

LX-0001 passed only on injected SolidiFI snippets, and its Sentinel review recorded three limits:

- a one-token text search would also pass that benchmark;
- harmless `==`/`%` uses were never tested;
- real-world code was never tested.

The owner asked that LX-0001 stay unpromoted and be re-evaluated more strongly. This experiment tests the **same frozen rule**, byte-identical to its LX-0001 registration (`apps/api/src/engine/candidates/structural-time-c1.ts`, hash in `prereg.json`), on real audited contracts.

## 2. Hypothesis

`structural-time/c1` finds real time-manipulation (SWC-116) issues in audited contracts better than a text search for the block timestamp, and stays quiet on harmless `==`/`%` uses of the timestamp.

## 3. Systems

| | What |
|---|---|
| **Under test** | `structural-time/c1`, unchanged |
| **Frozen baseline** | The active structural analyzer. It has no time-manipulation class, so it flags nothing. |
| **Text null** | A function whose lines mention `block.timestamp` or `now` (comments stripped) |
| **Random null** | 20,000 seeded draws of as many functions as the candidate flagged, from the text null's flags |

## 4. Development material and the expected outcome (declared before grading)

The DAppSCAN development half (the same reservation and checkout as LX-0006): 443 evaluable files. `dev-run.json` has the result:

- **Real labels:** the candidate finds **0 of 26** SWC-116 positive functions (10 DApps). The text null finds 26 of 26, at precision 0.044.
- **Controls:** the authored controls (`eval/loop/controls/swc-116/TimeControls.sol`, written before the dev results) **flag 8 of 15 harmless functions**, and 5 of 5 vulnerable ones.

Most real SWC-116 labels are deadline and period comparisons (`<`, `>=`), which the rule deliberately leaves alone. The expected verdict is therefore **fail**, and the control check C4 is known to fail already. The experiment is registered anyway, so that this limit becomes a graded, kept record on unseen material rather than a dev-half anecdote.

## 5. Unseen evaluation material

The DAppSCAN unseen half: 323 DApp folders, none opened yet. Parts A and B are as in LX-0006 and are reported.

Contamination is as declared in LX-0006 §5.

## 6. Metric and pass rule (frozen in `eval/loop/grade-dappscan.ts`, `verdict`)

The unit is a function. It is positive when an SWC-116 label line falls inside it.

| Outcome | Condition |
|---|---|
| Insufficient | Fewer than 15 positive functions overall |
| Pass | C1–C5 all hold |
| Fail | Any check fails |

- **C1.** Recall ≥ 0.5.
- **C2.** Precision above the text null, with a DApp-cluster bootstrap 95% lower bound > 0.
- **C3.** Random-null p < 0.05.
- **C4.** At most 2 of the 15 harmless controls flagged.
- **C5.** Recall above the active analyzer.

Command, run once: `npx tsx eval/loop/grade-dappscan.ts <dappscan> unseen SWC-116 eval/loop/controls/swc-116 > result.json`

## 7. Cost, review, promotion

The run is offline and costs nothing.

- **Sentinel review:** as for LX-0006.
- **On fail:** LX-0001's state stays "awaiting the owner", and a lesson is written to loop memory: the rule failed on real code. The planner then stops running it in shadow, until a new experiment names new evidence.
- **Promotion:** none.
