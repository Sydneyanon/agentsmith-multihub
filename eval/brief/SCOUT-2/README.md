# SCOUT-2: lens sweeps vs a top-5 scout and vs unlensed sweeps (decision 32 + TSK's PLAIN arm) — DRAFT

Built 2026-12-06 on branch `claude/scout-2` (local). Not frozen, not pushed, and nothing run on the sample.

| file | what |
|---|---|
| `prereg.md`, `prereg.json` | the DRAFT experiment and its sha256 list (`prereg.json` is filled at the freeze) |
| `sample.json` | 12 projects (2023-2025), 121 graded locations, 5 reserves; sealed and reservation checks (`scripts/scout/sample2.py`) |
| `bundles-sweep.json` | dry-run build of the 108 sweep and control folders (4 lens, 4 PLAIN and CTRL per project): hashes and dispatch order (`build_bundles2.py sweep`) |
| `prompts/` | `task-template-{MONEY,PERMS,MATHS,ORDER}.md` (lens sweeps), `task-template-PLAIN.md` (unlensed sweep, used by PLAIN1–4), `task-template-RANK.md`, `task-template-CTRL.md` (= SCOUT-1 S1, byte-identical), `dispatch-template.txt` (= SCOUT-1's) |

Scripts are in `scripts/scout/`. SCOUT-1's scripts are reused unchanged and imported, never edited.

| script | what |
|---|---|
| `scout2-precheck.mts` | `project-check.ts` without `eval/blind-exclusions.json`, for picking candidates; the full check is pending |
| `scout2_meta.py` | contest metadata from report text and git: platform, report date, audited commit |
| `sample2.py` | the sample: candidates, scope, size, labels and locations, sealed check, selection |
| `build_bundles2.py` | sweep and control folders; rank folders with `UNION.json` once the sweeps are in |
| `scout2_lib.py` | answer parsers (tolerant of long lists), the union, the rank order, checker tags |
| `scout2-checkers.mts` | Slither and RULES-1 signals per project, through the verified image and runners |
| `grade2.py` | the grader: P1 (lens union vs CTRL) and P2 (lens union vs PLAIN union) under Holm, noise guard, secondaries |
| `test_grade2.py` | grader tests (pytest, synthetic data) |

Label tools: DEV-LIB's own `parse_reports.py` and `locate.py`, at `41ef08a`, unchanged.
