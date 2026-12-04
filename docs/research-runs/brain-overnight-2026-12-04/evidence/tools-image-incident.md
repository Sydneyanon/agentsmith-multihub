# Tools image: integrity incident and restoration (2026-12-04, overnight)

## What happened (my error)

- To diagnose the 8 Slither compile failures, I ran the image's Slither directly (`image/venv/bin/slither`) outside the sandbox.
- The interpreter wrote CPython bytecode caches into the image: 856 `.pyc` files in 99 `__pycache__` folders under
  `image/python`. Sandboxed runs mount the image read-only and never do this.
- `verifyToolsImage` then failed (python 3.12.13 tree digest no longer the lock's a8e0ba16…). The failure was found when the
  Stage 6 dev iteration 2 refused to start.

## Restoration

1. I removed the 99 `__pycache__` folders newer than the incident. Every new file was a `.pyc`; no other file type was new.
2. This also removed one ORIGINAL folder (`lib/python3.12/encodings/__pycache__`), which had existed before and got a new
   timestamp.
3. I restored that folder byte for byte (`cp -a`) from the read-only earlier copy `image.lock-bbc15f20/python`. That copy's
   tree digest equals the lock's (a8e0ba160566e7fe…).
4. Check: `diff -rq image.lock-bbc15f20/python image/python` shows no differences. `verifyToolsImage` returns ok with lock
   8a11093329f64b4bf87bdc56557a75f8427428d307735f91c86e5727eec99c3a, as before.

Nothing was downloaded. No artifact was added, replaced or upgraded. forge, every solc, forge-std and the Slither virtualenv
trees were never changed: the venv digest was equal throughout (f2827217…).

## Exposure window and impact

- **Window:** from the direct Slither run (about 10:36 UTC) until the restoration (about 10:44 UTC).
- **Processes running in the window:** the graded Stage 5 run (b6zsingnb) and the recovered-contract five-engine run (run5).
  Both had verified the image at start. Runs verify once and record `verified: true` for every run, so their records do not
  show the window.
- **Graded Stage 5, candidates:** they use forge and solc only. Those trees were untouched, so there is no impact on
  candidate outcomes.
- **Graded Stage 5, baseline:** the baseline also runs Slither (Python). It was processing inventory versions during the
  window. Slither baseline results computed in the window ran with the extra bytecode caches present. The caches were compiled
  by the same interpreter from the same unchanged source files, so semantics are identical. The run, however, records
  `verified: true` for a window in which the image was not byte-identical to its lock.
  - Assessed impact on outcomes: none expected.
  - A check is possible: the graded run caches every Slither raw output under its lock key. After the run, the Slither
    outputs can be re-run on a verified image and compared byte for byte. That check is listed in the final report.
- **run5:** Slither ran on the recovered contracts processed in the window. The extra files were caches of the same,
  unchanged source files, compiled by the same interpreter. Even so, the Slither portion of those records is re-run after
  restoration, and both results are kept.
- **Lesson:** never execute image binaries outside the sandbox. Diagnose Slither through `runSlither`, which mounts the
  image read-only. Or, if a direct run is unavoidable, copy the image first and set `PYTHONDONTWRITEBYTECODE=1`.
run5 log lines 19-72 (10:34-10:42 UTC, conservative superset of the 10:36:41-10:42 window)

## Follow-up check (done)

- Every Slither baseline output of the graded Stage 5 run (143 inventory versions) was re-run on the restored, verified image.
- The results (raw output sha256, detections and compilations) were compared with the graded run's cache.
- Result: 143 of 143 identical, 0 different (`s5-slither-recheck.json`).
- The incident had no effect on any graded Slither output. The graded candidates never used the affected tree.
