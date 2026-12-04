# N-02 corrections

| # | Claim | Correction | Files | Diff |
|---|---|---|---|---|
| 1 | Cache claim: every engine output came from caches | Structural, Weirdness and APEX were re-executed in-process. Slither and Foundry came from raw caches keyed by input and tools lock, not by engine code (N-14). | `eval/loop/calibration/matrix-0001.json` (`note`), `eval/loop/calibration/README.md` | `matrix-0001.json.diff`, `README.md.diff` |
| 2 | "5 false positives" on the fixed versions | 4 of 10 fixed versions flagged, 5 flags. APEX flagged 4; Weirdness flagged 1, on a version APEX also flagged. | `README.md`, `misses-0001.md`. The `sessions.md` wording is corrected by an appended entry, because the log is append-only. | `README.md.diff`, `misses-0001.md.diff` |
| 3 | A "0.8 overflow detector" exists | No such detector exists or ever did. Evidence is in `eval/layer1/CORRECTION-2026-12-05.md`. | `eval/layer1/RESULT.md` (marked correction, original kept), new `eval/layer1/CORRECTION-2026-12-05.md`. `REGISTRATION.md` is not edited, because it is a preregistration. | `layer1-RESULT.md.diff` |
| 4 | Test counts | See `eval/brief/N-03/tests.md`. | | |

**The cycle report** (`eval/loop/calibration/cycle-report-0001.md`) already says "4 false positives on fixed versions" and makes no cache claim, so it is unchanged.

**`docs/vuln-detection-benchmark.md`** does not exist on this branch, so there is nothing to correct there.
