# Phase 1 scoreboard (CLAUDE-BRIEF exit test), graded on dev only

`scoreboard.txt` is the readable scoreboard and `scoreboard.json` holds the same figures in full. No held-out data was read: the held-out set stays sealed with Grok.

## How it was produced

1. **From scratch.** `scripts/calibration/scoreboard.ts --from-scratch` ran on an empty work dir at commit 5656fba, from 01:26 to 01:58 UTC (`from-scratch.log`). It regenerated the 132 mutation controls and ran the five engines on all three sets, each with an empty cache. The step logs are in `from-scratch-logs/`:

   | Set | Entries | Cells | Time | Cache |
   |---|---|---|---|---|
   | library | 153 | 815 | 539 s | 0 hits |
   | mutation | 132 | 1320 | 870 s | 0 hits |
   | real | 31 | 310 | 503 s | 0 hits |

2. **Re-scored.** The same work dir was scored with `--runs` at 83ad7d4 (`rescore.log`). That commit adds Grok's #12 fields and changes only the scoring, not the runner or the engines.

## Reproduction

The from-scratch cells are byte-identical to the frozen Q-004 baseline inputs (`cells-sha256.txt`):

| Set | cells sha256 | Same as |
|---|---|---|
| library | f1375320… | run-0002 |
| mutation | 380bc66c… | mut3 runs 1 and 2 |
| real | 7abf382c… | dev pairs runs 1 and 2 |

Q-004's pinned index sha256 is 2fc9e3f3c8be8a804f72e28eb3fc1b6e65179a045f0b34d24e0405ec35b6d945, so metric 6 is 0 for every engine by construction: the run is the baseline.

## What each line means

- **Metrics 1 and 2:** confirmed historical vulns.
  - The 31 real pairs (report, fix-commit or poc) are scored at function level.
  - No SmartBugs entry is confirmed by those levels. The dataset label is not confirmation.
- **Metric 3:** false alarms on fixed versions, for the real and mutation sets, never pooled.
- **Metric 4:** Foundry reproduction.
- **Metric 5:** the ledger improvements, counted separately at each stage: graded, Sentinel-confirmed, Grok-verified and TSK-merged.
- **Metric 6:** against the Q-004 baselines.
- **N-11 location (library, 143 labelled):**
  - loose means line-or-function; strict means a finding within 5 lines of a labelled line;
  - union: loose 101, strict 99.
- **Per engine and set:**
  - reach is cells that ran out of all cells;
  - recall is vulnerable versions detected out of vulnerable versions that ran, with the total of all vulnerable versions in brackets;
  - false alarms are fixed versions flagged out of fixed versions that ran, with a 95% Wilson interval;
  - abstains are counted by state and code.
- **APEX caveats (Grok #12):**
  - the margin is one flag (7/128 would fail);
  - the 95% interval is 2.2%–9.8%;
  - APEX fired on 10 of 128 vulnerable versions.
- **Unmeasured:** challenge and claude. The Brain routes them, but no calibration cell measures them. They are not zero.

## Not done

- No engine was changed in Phase 1, so nothing here is an improvement. Status: graded on dev.
- Slither compiles 3 of the 62 real-pair cells (59 compile_failed): Q-018, solc coverage. Foundry reaches 0 real cells.
- Both are Phase 3 targets, scored against the pinned Q-004 baseline.
