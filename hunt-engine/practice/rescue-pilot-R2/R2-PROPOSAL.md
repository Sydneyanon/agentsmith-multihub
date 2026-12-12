# Rescue pilot R2: proposal for TSK's approval (DRAFT, not a preregistration, nothing launched)

Once TSK approves, this text becomes `PREREG.md` in this folder. That file is pushed with the SHA256SUMS of every
frozen file before any agent runs, and is never edited after that. R1 keeps its INCOMPLETE result, and none of its
files change.

## Question (unchanged from R1)

Does adding the rescue stage recover genuine Medium/High bugs that normal AgentSmith misses, without an unacceptable rise in false alarms or human review load? The rescue stage re-triages the reviewers' dismissed items, writing a forge test for each, and then runs checker v5, hv2.1 and the judge on the results.

## What changes from R1, and only this

| | R1 | R2 |
|---|---|---|
| Runner | v1: kills a run at its peak context | v2: compaction allowed; stops on new tokens, dollars (CLI cap plus estimate × 1.3), processed tokens, peak backstop 220K and time |
| Reading | whole files | the code map plus MAP-PREAMBLE-v3, for every agent that reads the contest code (harness, reviewers, rescue, Sentinel) |
| Caps | sized from older, smaller cases | sized from the Renzo calibration (176K new tokens and US$2.60 for one Opus reviewer on 219 KB of scope) |
| Hard cap | 2.5M tokens and US$120 | US$120 (CLI cost of finished runs plus the full cap of running ones) |

Everything else is R1's frozen design:

- the same unseen set (sukukfi, bitvault, hybra ve33/) and the same sealed key, which is still unread;
- the same engine commit, prompts, harness → freeze → rescue → v5 → hv2.1 → judge chain, matcher and Sentinel;
- the same measures (R_key, R_new, false VERIFIED, false HUMAN_REVIEW, review load, missed rescues, N recall, cost);
- the same limits L1–L5 and the same outcome rule (PROMISING / NO-GO / INCOMPLETE).

Fresh runs in new folders (`unseen1/runs2`, `ops2`); R1's capped outputs are not reused.

**Both arms use identical reading tools.** The normal arm (N) is reviewers A and C per case. The rescue arm (R) is exactly those same runs plus one rescue agent per case. Rescue never changes or removes an N claim (L4).

## Caps and expected spend

| Stage | Runs | Per run | Worst case | Expected |
|---|---|---|---|---|
| Harness (Opus) | 3 | 250K new, US$8 | US$24 | ~US$9 |
| Base reviewers (Opus) | 6 | 400K new, US$10 | US$60 | ~US$25 |
| Rescue (Opus) | 3 | 400K new, US$10 | US$30 | ~US$12 |
| Judge (Fable, frozen hv_judge, ≤10 items) | ≤10 | its frozen 60K / US$3 | US$30 | ~US$8 |
| Matcher (Opus) | 3 | 120K new, US$3 | US$9 | ~US$3 |
| Sentinel (Fable) | 1–3 | 200K new, US$8 | US$24 | ~US$8 |
| **Total** | | | **US$177** | **~US$65** |

All runs: compaction window 160K, peak backstop 220K. Prices are charged at the 1-hour cache-write rate, the conservative choice.

**Pilot hard cap: US$120.** The driver refuses any run that could take committed spend past it. Committed spend is what finished runs actually cost, plus the full cap of runs still going.

Every cap is checked after the request that crosses it, so a run can overshoot by one request. The caps above sit one request below their real limits for that reason.

The judge keeps its frozen v1 runner, as hv2.1 was accepted. A judge stopped by its cap returns HUMAN_REVIEW, never CONFIRM. That counts against L2 and L3 and is never a gain.

## Order of work, with checkpoints

1. Code maps for the three cases are built locally: free, and already done. Only their sizes have been looked at.
2. Harness agents (3) run, then the operator freezes each case as in R1. If a case's harness fails, that case is a coverage failure.
3. Base reviewers (6) run. **Checkpoint:** if any base run is stopped by a cap before writing claims.json, the operator stops and reports to TSK before rescue. This is the R1 failure mode, so it gets a deliberate stop.
4. Rescue agents (3) run, then v5, hv2.1 and the judge.
5. Grading: matcher (3), Sentinel on every rescue claim that ends VERIFIED or HUMAN_REVIEW, then the reproduction check. Results are written as new files.

## What R2 can and cannot show

- It measures whether rescue adds genuine Medium/High finds on unseen code, under explicit false-alarm limits. That is the milestone question.
- It does not measure whether the code map itself finds more bugs than whole-file reading. Both arms use the map, as TSK required. Under R1's settings whole-file reading could not finish on these cases at all, so there is no working "old way" to compare it with here.
  - The map's own acceptance rests on the two independent reviews, the dev-case regression (T3) and the calibration run.
  - If TSK wants a direct map-versus-no-map detection test, it would be a separate experiment on graded dev cases.
- Three cases cannot reach the +2 milestone by themselves. PROMISING means "worth the next stage".
- Prior exposure: these 2025 reports may be in the models' training data. Exposure helps both arms equally, so it cannot create a difference between them.

## Files

- `tools/pilot2.py`: the driver, dry-run tested. It builds and copies the maps, adds the preamble to code-reading prompts, uses runner v2 and keeps the dollar ledger.
- Reused unchanged: R1's prompts, `make_base.py`, `freeze_case.py`, and the frozen tools (`codemap.py` and `capped_agent_v2.py` at the commit that freezes R2, plus v5, hv2.1, the judge, the guard and the sandbox).
