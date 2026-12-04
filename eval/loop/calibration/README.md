# Historical calibration (loop tasks Q-003, Q-012, Q-013, Q-016)

Each pass writes `matrix-<n>.json`, built by `scripts/loop/calibration-matrix.ts` (tested) from the brain cycle's
provenance-checked engine cells. The rules are in the file and in the matrix's own `rules` field. Nothing in a matrix is estimated.

## Pass 1: matrix-0001 (2026-12-04)

**Input:** `npm run brain:cycle -- --offline` at 8a85222, five engines, 5,410 cells, 751 executed, 0 provenance failures.
- Structural, Weirdness and APEX run in-process and were re-executed in this run. Slither and Foundry outputs came from the library's raw caches, keyed by input content and tools lock 8a110933 but not by engine code. N-14 replaces the key and re-runs the matrix from a cold cache. (Corrected 2026-12-05, CLAUDE-BRIEF N-02; the earlier text said every output came from caches.)
- Cycle report: `cycle-report-0001.md`.

**Coverage:** 153 of the 1,072 library entries have code: 143 SmartBugs-curated (vulnerable version only) and 10 synthetic pairs.
- The 919 DeFiHackLabs entries hold no code in the library. Their recovered source (466 contracts) is task Q-021.
- There are 0 real vulnerable/fixed pairs (Q-017).

**Results (153 vulnerabilities):**

| Status | Count |
|---|---|
| Detected (Structural or Slither raised the labelled class, or Foundry reproduced it) | 111 |
| Flagged only, by Weirdness or APEX without a class | 7 |
| Missed by every engine that analysed it | 35 |

**By engine (vulnerable versions):**

| Engine | Result |
|---|---|
| Structural | 99 detected, 54 missed |
| Slither | 94 detected, 51 missed, 8 not analysed (compile failed) |
| Weirdness | 44 flagged, 109 quiet |
| APEX | 15 flagged, 126 quiet, 12 not analysed |
| Foundry | 1 reproduced, 18 not reproduced, 72 not analysed (69 `unsupported_by_model`), 62 not applicable (no lead to reproduce) |

**Fixed versions (10, all synthetic):**
- Structural and Slither rejected all 10.
- **4 of 10 fixed versions were flagged, with 5 flags in total.** APEX flagged 4 (reinit, cross-function reentrancy, unchecked call, unchecked send). Weirdness flagged 1, the cross-function reentrancy version that APEX also flagged.

**Misses by class:**

| Class | Missed of total | Notes |
|---|---|---|
| arithmetic | 16 of 16 | including the synthetic unchecked block |
| time-manipulation | 5 of 5 | |
| front-running | 4 of 4 | |
| denial-of-service | 4 of 6 | the other 2 were flagged only |
| bad-randomness | 3 of 9 | |
| other | 2 of 3 | |
| short-addresses | 1 of 1 | |

Unchecked-call (54), reentrancy (33), access-control (19 of 21) and the initializer pair were all detected.

**Limits:**
- Precision cannot be measured on SmartBugs, because no fixed versions exist. A class that is "detected" there may be raised on any contract.
- The fixed-version false-positive rate rests on 10 synthetic pairs only.
