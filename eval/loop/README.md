# The self-improvement loop: how a cycle runs, and how to resume one

Everything here runs offline. Nothing promotes. A pass waits for the owner's approval.

| Step | What | Where |
|---|---|---|
| 1. Investigate / 2. Observe | Engines run, and each engine's outcome is recorded per contract | `docs/research-runs/*/recovered-run/` |
| 3. Learn | Experience records are derived from the outcomes | `apps/api/src/brain/loop/selection-learning.ts` |
| 4. Weaknesses | A ranked list, with evidence for each item | `AUDIT.md`, ledger `weaknesses` |
| 5. Improve | Candidate, hypothesis, frozen baseline and preregistration, **committed and pushed before grading** | `experiments/LX-*/prereg.md`, `prereg.json` |
| 6. Test | The frozen grader runs once on unseen material; fail and insufficient results are kept | `experiments/LX-*/result.json`, `result.md` |
| 7. Sentinel | A fresh reviewer sees the frozen files and raw output, but not the author's reasoning | `experiments/LX-*/sentinel-review.md` |
| 8. Apply | Lessons are stored in loop memory; a later investigation retrieves them and its decisions change | `memory/*.json`, `later-investigation.ts`, ledger `retrievals` |

## The ledger is the record

`ledger.json` is the record. It is compiled into the API by `npm run loop:ledger` (`--check` detects drift) and served read-only at `GET /v1/loop`. The Loop tab draws only from that endpoint.

The validator (`apps/api/src/brain/loop/validate.ts`) refuses any of the following:

- an out-of-order event, because the ledger is append-only;
- an input that names no earlier event;
- an improvement marked active or approved without the owner's approval;
- a verdict without a preregistration;
- a repeat of a failed experiment that names no new evidence (`retry_of` and `new_evidence`).

## Preregistration rules

- **A class-map change states a class-precision bound.** This is the share of the mapped class among all library vulnerable files the
  detector marks. The default is at least 50%, and it is part of the pass rule. Recall alone does not pass a class map. Source: Grok,
  thread 0bd36050 #4. N-30 passed recall at 5/24 precision and was rejected (`eval/brief/N-30/decision.md`).

## Resuming an interrupted run

The Slither runners (`run-solidifi-slither.ts`, `later-investigation.ts`) write their outcomes after every file. Running them again with the same output file skips what is already done.

A runner stops on `tool_unavailable`, because an infrastructure failure is not an outcome. This rule came from amendment A1 of LX-0002.

## Runs that changed nothing

A grader run produces a result even when the verdict is fail or insufficient, and that result is recorded. A loop that ran but improved nothing shows up as exactly that: the operational efficiency rises, and the proven security count stays at 0.
