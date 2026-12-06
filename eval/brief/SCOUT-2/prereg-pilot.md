# SCOUT-2 PILOT A: pre-registration (frozen before any attempt)

Status: FROZEN at push. `prereg.md` in this folder is the design for the full SCOUT-2 run. It stays a DRAFT and is not graded
here; this file states what the pilot changes. Where this file is silent, `prereg.md` applies as written.

## Why a pilot
- TSK, 6 Dec 2026: usage credits are low (about 2% left), so the full run (12 projects, about 14M tokens) cannot be afforded now.
- TSK chose Pilot A: 2 projects, the lens sweeps plus the control only.
- This is an early signal. It is not the SCOUT-2 verdict.

## Universe
- Projects (from `sample.json`):
  - `2023-06-lybra`: 25 graded locations;
  - `2024-04-teller-finance`: 25 graded locations.
- These two were chosen because they hold the most graded locations per token. That was decided from location counts only;
  no attempt had been run.
- The other 10 projects and the 5 reserves are not run.

## Arms run
| Arm | What it is |
|---|---|
| MONEY | lens sweep, `prompts/task-template-MONEY.md` |
| PERMS | lens sweep, `prompts/task-template-PERMS.md` |
| MATHS | lens sweep, `prompts/task-template-MATHS.md` |
| ORDER | lens sweep, `prompts/task-template-ORDER.md` |
| CTRL | SCOUT-1's S1 prompt, byte-identical, top 5 |

- Not run: PLAIN1-4 and RANK. P2 (lenses vs plain sweeps), the rank secondaries and LENS-EFFECT are therefore not tested and
  are reported as NOT RUN.
- Bundles: `<contest>-<arm>/` as listed in `bundles-sweep.json` (sha256 of TASK.md, scope.txt and the project file list).
- Agents run with the SCOUT-1 dispatch prompt (`prompts/dispatch-template.txt`), with general-purpose agents on the same model
  as SCOUT-1. The token cap is 150,000 per agent.

## Order and stop rule
1. The five lybra attempts run, and their answers and usage are saved verbatim on the branch.
2. Teller's five attempts run only after TSK has checked usage and said go.
- If credits run out part-way, the saved answers are kept, and the missing attempts are run later from the same frozen bundles.
- An attempt that ends without the JSON block is graded as `prereg.md` §4 states (salvaged items, or empty). It is not re-run.

## Decision (pilot)
- **P1 only, with no Holm correction** (P2 is not run). Coverage is U, the union of the four lens lists, against C, CTRL's
  first 5 suspects. The test is SCOUT-1's location-matching rule (`grade.py` `at`, imported by `grade2.py`), with an exact
  one-sided McNemar, p = P(X ≥ c), X ~ Bin(b + c, ½), alpha 0.05, c > b.
- The noise guard is unchanged: the median over the pilot projects of unmatched union places per 1,000 in-scope lines is ≤ 30.
- **PILOT-PASS iff P1 passes AND the noise guard holds.** Anything else is PILOT-FAIL, and the result is kept either way.
- Secondaries from `prereg.md` §6 are reported where their arms ran: per-lens unique coverage and overlap, items and noise per
  lens, checker tags, and tokens.

## Grading
```
python3 -I scripts/scout/grade2.py eval/brief/SCOUT-2/sample.json eval/brief/SCOUT-2/answers \
    <checkers dir> eval/brief/SCOUT-2/raw/usage.tsv <out.json>
```
- `grade2.py` grades only the projects whose arms answered.
- Checkers (Slither and RULES-1, no AI cost) run on the two projects with `scripts/scout/scout2-checkers.mts` before grading.
  Their tags never change coverage.

## Reuse in a later full run
The pilot answers may count in a later full SCOUT-2 run only if that run's prompts, bundles and grader are byte-identical to
the hashes in `prereg-pilot.json`. Otherwise the full run re-runs these two projects.

## Limits (stated before results)
- Two projects give low power.
- With lybra and teller, a large share of the result comes from two codebases.
- The projects are public 2023-24 contests, so recall from training cannot be ruled out.
- Graded locations come from DEV-LIB's parsers, as in SCOUT-1.
- The dev-pool name check (TSK-approved, run once): every full name had 0 hits. The short name 'cap' had 2 hits, but cap is
  not in this pilot.
- Project check of record: the builder's stricter pinned pre-check (`scout2-precheck.mts`, entries.json pinned at 835f693),
  which refused none of the repositories. `project-check.ts` was not run, because it reads a sealed file.
