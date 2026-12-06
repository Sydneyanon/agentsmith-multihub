# SCOUT-1: AI scouts vs today's engines on whole projects (decision 31)

Tools and a draft. No graded attempt has been run.

| file | what |
|---|---|
| `prereg-draft.md` | the experiment: arms E vs M (the merged scout team), secondary S1/S2/S3; frozen by the main session as `prereg.md` |
| `sample-proposal.md`, `sample.json` | 11 projects, 94 graded locations; sealed and reservation checks; gaps |
| `tool-fit.md` | the practice-project check of the map and checklist (2022-02-foundation), gaps and fixes, map fidelity |
| `E-arm.md` | how arm E is produced (Phase B collector unchanged, HUNTER-2 `hints.py` ranking, top 5 places) |
| `tools/CHECKLIST.md` | technique cues for arm S3 (from MODERN-LIB `techniques.md`, 2023-2025 incidents) |
| `prompts/` | dispatch template and the S1, S2 and S3 task templates (`{TOKEN_CAP}` is filled in by `build_bundles.py`) |

Scripts are in `scripts/scout/`:
- `project_deps.py`: builds the project folder;
- `build-map.mts`, `map-lib.ts` and `slither_facts.py`: build MAP.md and map.json;
- `engines-universe.mts`, `phase-b-collect.mts` and `engines_top5.py`: arm E;
- `build_bundles.py`: builds the scouts' folders;
- `sample.py`: builds the sample;
- `grade.py`: grades the answers.

Tests are `map-lib.test.ts` (vitest) and `test_grade.py` (pytest).
