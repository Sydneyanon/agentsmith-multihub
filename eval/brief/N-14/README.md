# N-14 cache keys and Q-021 runner: cold and warm run

Commit under test: 1eb7c40 (runner, keys, labels). Commands are in `cold-run.log` and `warm-run.log`; paths are redacted as `<scratch>`.

| Run | Cache files before | Hits | Misses | Cache files after | Time |
|---|---|---|---|---|---|
| cold (`cold-run.log`, `run.json`) | 0 | 0 | 815 | 815 | 539 s |
| warm (`warm-run.log`, `run-warm.json`) | 815 | 815 | 0 | 815 | 1 s |

- Cells: the warm run's 815 cells are identical to the cold run's, ignoring the `cache` field.
- Key parts: engine, engine version, sha256 of the engine's import closure (`fingerprints.json`), tool versions, config and input sha256. `cache.test.ts` shows each part changes the key.
- Against matrix-0001 (built by `brain:cycle`): 0 of 153 rows differ on status, result, reason, detected_by, flagged_by, reproduced_by or false_positive_by. 46 cells differ in detail text only, because the runner writes Weirdness as "1 question(s)" without the per-rule tally ("W5a 1").
- Disclosure: at 22:40Z, while this run was on its last entries, a shell slip of mine ran `npm ci` in this worktree; it replaced the symlinked node_modules with a fresh install from the same lockfile (`npm ls` exit 0). No cell shows an error state, and every row matches matrix-0001.
- Not done: the frozen cycle caches (`cells.ts`, `foundry.ts`) are untouched; the keyed cache lives in the calibration runner only.
