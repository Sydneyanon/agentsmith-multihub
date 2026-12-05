# Q-004: frozen per-engine baselines

This folder holds one file per engine: every cell that engine produced on the three dev sets. Each cell has the entry, version, state and outcome.

- Each file is keyed by the engine's code fingerprint (N-14) and the tools lock.
- `baselines.json` indexes the files with their sha256.
- **Pin the index sha256 `2fc9e3f3c8be8a804f72e28eb3fc1b6e65179a045f0b34d24e0405ec35b6d945` in a preregistration.**
- The metric "previously missed now detected" is read against these files only (`previouslyMissedNowDetected` in `scripts/calibration/baseline.ts`).
- Built on dev sets only. No held-out data is read or included.

## Sets

| Set | Run | Entries file | Entries | Cells per engine | cells sha256 |
|---|---|---|---|---|---|
| library | run-0002 (N-11) | `library/records/entries.json` at 291b5ba (sha256 be614517…, the file run-0002 used, before N-10 added fields) | 153 | 163 | f1375320… |
| mutation | mut3 run 1 (N-13, 132 included controls) | mut3 `entries.json` (sha256 cb691474…) | 132 | 264 | 380bc66c… |
| real | dev pairs run 1 (P1-dev-pairs) | `eval/brief/P1-dev-pairs/entries.json` (sha256 3f27654d…) | 31 | 62 | 7abf382c… |

The library run comes from run-0002, so the cells and outcomes are exactly the ones N-11 scored.

## Engine code fingerprints and tools lock

All three runs used the same engine code and tools lock. `baseline.ts` refuses sets that differ.

| Engine | Code fingerprint |
|---|---|
| structural | 8fe2cdd0f188 |
| slither | 8fe2cdd0f188 |
| weirdness | 3eb28b509085 |
| apex | 6af2d4f77b5e |
| foundry | 3211fda8feda |

Tools lock: 8a110933….

## Commands

Freeze:

```
npx tsx scripts/calibration/baseline.ts \
  --set library=<run-0002>:<library entries @291b5ba> \
  --set mutation=<mut3-run-1>:<mut3>/entries.json \
  --set real=<dp-run-1>:eval/brief/P1-dev-pairs/entries.json \
  --out eval/brief/Q-004
```

Output: `q004.log`.

Verify:

```
npx tsx scripts/calibration/baseline.ts --verify eval/brief/Q-004
```

Output: `verify.log`. Every file was ok, and the index sha256 is as pinned above.

The same engine on the same inputs gives byte-identical files: one file per engine, cells sorted, only the fields grading reads. This is covered by `scripts/calibration/baseline.test.ts`.

## Not done

- No preregistration pins this yet; that belongs to the next experiment.
- An engine change produces a new fingerprint and needs a new baseline. This one is never edited.
