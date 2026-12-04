# Development note: liveness/unbounded-loop/c1 (SWC-128) was NOT registered

Recorded on 2026-12-04 so that this negative development result is kept. Nothing here is graded.

## What was tried

- **Gap targeted.** The active analyzer has no liveness class. DAppSCAN has 38 SWC-128 labels on its development half.
- **The candidate.** `apps/api/src/engine/candidates/unbounded-loop-c1.ts` flags a loop whose bound is growing storage: the length of a storage array, or a storage counter.
- **Authored controls.** `eval/loop/controls/swc-128/LoopControls.sol`.
- **Grader.** The function-level grader `eval/loop/grade-dappscan.ts`.

## Development-half result (`unbounded-loop-c1-dev-run.json`)

| | Candidate | Text null (any loop) |
|---|---|---|
| Recall (35 positives, 25 DApps) | 0.29 | 0.89 |
| Precision | 0.050 | 0.056 |
| Harmless / vulnerable controls flagged | 0 of 12 / 7 of 7 | 12 / 7 |

- The bootstrap interval of the precision difference spans zero: [-0.033, 0.025].
- The random null gives p = 0.74.
- Restricting to files that carry an SWC-128 label gives the same picture: precision 0.34 against 0.35.

## Changes made during development (disclosed)

1. Types are compared without spaces. The parser writes `address [ ]`; the controls found this.
2. A local that caches a storage length carries that bound.
3. `x.length()` on a set held in storage counts.

After these, the rule's precision equals the text search's.

## Why it was not registered

- **Two kinds of labelled loop.** Auditors labelled caller-bounded batch loops as SWC-128 as often as storage-bounded ones.
- **Unlabelled positives.** Many textbook storage-bounded loops are unlabelled, for example `distributeRewards` over `stakeholders`.
- **No discrimination.** On these labels a structural definition of "unbounded" does not separate better than finding any loop. Registering a test the dev half already shows the rule cannot pass would add nothing.

## The kept lesson

DAppSCAN SWC-128 labels cannot show a structural loop rule beating a text search. A future liveness candidate needs material with explicit negatives: either paired fixed versions, or owner-adjudicated loops.
