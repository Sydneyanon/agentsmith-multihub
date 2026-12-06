# PHASE-B pre-registration: baseline of the existing bug-finding pipeline on DEV-LIB

Written 2026-12-06, before any engine has run on any DEV-LIB file. This folder is committed and pushed before the run.

- **What this is.** A baseline measurement of the engines as they are, on development data. It is not an experiment on a
  candidate. There is no pass or fail threshold. Every number is kept, including zeros and failures.
- **What it is not.** It is not a held-out or sealed result. No engine, rule, mapping or template is changed or tuned. No
  frozen file is edited.
- Base: branch `claude/phase-b-baseline`, cut from `origin/claude/dev-library` at `acd30d6`.
- Results will be new files in this folder: `result.md`, `result.json`, `raw/`.

## 1. Universe

**Source.** `eval/brief/DEV-LIB/manifest.json` (309 findings from 19 contests; sha256 in `prereg.json`).

**Engine inputs.** `universe.json`, built by `scripts/phase-b/universe.py`, has one unit per distinct compile input:
- 110 vulnerable files and 14 fixed-twin files;
- each unit is the located file (`main`) plus its whole import closure, at the paths its build uses.

The closure bytes come from the DEV-LIB build area (`<scratchpad>/devlib/work/closures/<id>/`). Every file is re-hashed and must
match the sha256 in the committed `eval/brief/DEV-LIB/closures/<id>.json`; one mismatch aborts the build.

**Sealed check.** Each unit's main-file sha256 is compared with the 70 hash fields of `eval/brief/Q-017/heldout-manifest.json` and
`eval/brief/N-12/heldout-2-manifest.json` (hash fields only). Result: **0 of 124 matched**. No sealed path is opened.

**Scored universe (headline): compiling findings only.** These are rows with `compiles: true`, 211 in all. They are split by
location tier:

| tier | rule | compiling rows |
|---|---|---|
| **T1-lines** | `location.tier = report-lines`: the report's own line anchors. **Headline.** | 186 |
| T2-file+function | `report-file` with lines or functions (the report names the file and the functions) | 7 |
| T3-function-only | `report-identifier`: the report names only the function. Counted separately, never in the headline | 9 |
| T4-file-only | `report-file` with no lines and no functions. No location test is possible, so file-level only | 9 |

**Non-compiling findings (98 rows)** are not in any headline number.
- Each is run like the others: the parser engines (Structural, Weirdness, APEX) do not need a compile; Slither and Foundry are
  expected to abstain.
- They are reported in one table, `diagnostic_non_compiling`, marked diagnostic.

## 2. Pipeline stages: what runs, with exact commands

The stages are the five Library-study engines of the daily cycle (`scripts/brain-cycle/engines.ts`, `ENGINE_IDS`) plus the
in-process challenge stage. These are the same engines Q-018 engines-23 and RE-PRECISION used.

Each engine gets the unit's whole closure, the way the product's analysis steps get a snapshot with its dependencies. This differs
from the cycle's single-file runners, which would give only the located file and leave every import unresolved. Outputs are kept
for the located file only.

| stage | code (unchanged) | input | runs? |
|---|---|---|---|
| Structural | `computeStructuralAnalysis(closure)` (`apps/api/src/analysis/solidity/pipeline.ts`) | all closure files; findings in `main` kept | yes, in-process |
| Challenge | `computeChallenge(closure, Structural's main-file findings)` (pipeline.ts; the `challenge_leads` stage) | the findings as stored hypotheses; model input `null` | yes, in-process. It evaluates leads and raises none, so it is reported descriptively only |
| Slither 0.11.3 | `runSlither({ files: [main], dependencyFiles, remappings, image })` (`engine/tools/slither.ts`, C3/C4 per-file mode), 300 s cap | sandbox, no network, solc chosen from the pragma over the image's pinned set | yes |
| Weirdness | `weirdnessQuestions` on `buildProtocolModel`/`buildSharedModel` of the closure (cells.ts `WEIRDNESS_CONFIG`) | questions in `main` kept | yes, in-process |
| APEX | `computeApexShadow({ sources: closure, inScopePaths: [main], limits: APEX_CYCLE_LIMITS })`, summarised by `scripts/brain-cycle/apex.ts` | measurement only | yes, in-process |
| Foundry | `reproduceVersion` (`scripts/brain-cycle/foundry.ts`, unchanged) through `runTemplateReproduction` with the closure as `CompileContext`; frozen templates T-AC-ROLE@1, T-UC-SEND@1, T-OVF-WRAP@1 | see the Foundry notes below | yes |
| Claude specialist review (`claude` in `apps/api/src/brain/engines.ts`, step `specialist_review`) | needs the paid Anthropic API | – | **not run, needs a paid model API** (no spending) |

**Foundry notes.**
- Leads come from the Structural, Slither and APEX output on `main`.
- Only anchors whose function is in the unit's `scope_functions` run. That set is the union of the location functions of the unit's
  rows. No other anchor can change a location-checked number, and this keeps the forge time bounded.
- A fixed twin also re-runs its vulnerable unit's in-scope anchors, as the cycle does.

**Not run, besides Claude:**
- the four frozen Stage-5 candidates and the SK-* skeleton candidates (they are candidates, not the incumbent pipeline);
- every production, database or Fly path.

**Commands** (`S` = the session scratchpad; the tools image is verified first):

```
export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018
scripts/tools-image.sh verify                       # before; lock f0bb47807d03…
python3 -I scripts/phase-b/universe.py $S/devlib/work/closures eval/brief/PHASE-B/universe.json
for k in 0 1 2 3; do npx tsx scripts/phase-b/collect.mts eval/brief/PHASE-B/universe.json $S/devlib/work/closures $S/phaseb/raw-$k.json $k/4 & done; wait
# merge the four shard files into eval/brief/PHASE-B/raw/engines-raw.json (key = unit id; shards are disjoint)
python3 -I scripts/phase-b/score.py eval/brief/DEV-LIB/manifest.json eval/brief/PHASE-B/universe.json eval/brief/PHASE-B/raw/engines-raw.json eval/brief/PHASE-B
scripts/tools-image.sh verify                       # after
```

If a shard crashes, it is restarted. The collector skips finished units, and the restart is written in the result.

## 3. Catch rule (location-checked)

**An engine output is at the location of a row when:**
- it is in the row's file (`location.file`, which is the unit's `main`); and
- its line(s) intersect one of the row's line ranges (`location.lines`, inclusive), **or** its function name is one of the row's
  `location.functions`.

**What line and function each engine contributes:**
- **Structural:** the finding's `line` and `function`.
- **Slither:** any element in the file whose `[first, last]` lines intersect, or a `function` element whose name matches. Elements
  of type `contract` and `pragma` are ignored, since they span everything.
- **Weirdness:** the question's `line`, its `mechanism_lines` and its `function`.
- **APEX:** the violation's breaking `function` only (APEX reports no line).
- **Foundry:** the anchor's `function`.

**Primary: "detected" (class-matched at the location).**

| engine | counts when |
|---|---|
| Structural | it raises, at the location, a class that `ENGINE_CLASSES.structural[row.class]` accepts |
| Slither | it raises, at the location, a class that `ENGINE_CLASSES.slither[row.class]` accepts |
| Foundry | an anchor at the location has verdict `supports`, its template is not the measurement-only T-OVF-WRAP@1, its leads are not APEX-only (`brain.ts evidenceOf`), and its class equals `row.class` |
| Weirdness, APEX | never: they claim no library class |
| pipeline | any of the above |

`ENGINE_CLASSES` is in `apps/api/src/library/classes.ts`, copied into `score.py` and pinned by hash.

Stated now: only reentrancy, access-control, initializer and unchecked-call can be detected under this rule. The other 10 classes
(business-logic, token-accounting, denial-of-service, input-validation, signature-replay, arithmetic, front-running,
price-manipulation, arbitrary-call, other) have a detected recall of 0 by construction. That is reported, not hidden.

**Secondary: "lead" (any output at the location, any class).**
- Structural: any finding.
- Slither: any detection with impact High, Medium or Low. Informational and Optimization are excluded.
- Weirdness: any question.
- APEX: any violation.
- Foundry: any anchor with evidence `supports`.
- pipeline: any of these.

**Abstentions.** An engine that abstains or fails on a file counts as not catching it in the headline. The pipeline is measured as
it is. Per-engine "ran-only" recall is reported beside it.

## 4. Metrics

- **Recall** = caught / n, as a rate with an exact Clopper–Pearson 95% interval. It is reported:
  - per class and overall;
  - per engine and for the pipeline union;
  - for detected and for lead.
  - **Headline: T1-lines, compiling rows.** T2 and T1+T2 together ("documented") are reported next to it; T3 is reported
    separately; T4 is file-level only.
- **Challenge (descriptive).** For the class-matched Structural detections, the challenge outcomes (supports, contradicts, weakens,
  inconclusive).
- **False-alarm rate on fixed twins.**
  - The unit is a finding whose vulnerable file and fixed twin both compile: **11 pairs** (fiatDAO 5, FrankenDAO 6), on 10
    distinct twin files.
  - Line numbers do not carry over to the fixed file, so the location there is the row's `location.functions`, by function name.
  - An **alarm** is a detected (primary) or lead (secondary) output at that location on the fixed file, by the rules of section 3.
  - Rate = alarms / 11, with a Clopper–Pearson 95% interval, per engine and pipeline.
  - The same function-only rule on the vulnerable file is reported beside it. "Silenced" means flagged on the vulnerable file and
    quiet on the fixed one.
- **Sensitivity (descriptive, never the headline):**
  - T1 with a ±5-line tolerance (the brief's N-11 rule);
  - T1 at file level (any output in the file);
  - T1 ran-only per engine.

## 5. Folds and reporting split

- **By contest.** Every contest gets its own row: n located, detected and lead for the pipeline, with intervals.
- Four contests give 116 of the 309 rows. They are reported by name: Concur, Mochi, Rigor and veToken.
- Two pooled rows: the big four together, and all other contests together.
- Mochi has only 3 compiling rows, so its intervals will be wide; that is stated, not fixed.

## 6. No threshold

This is a baseline. There is no pass rule, no comparison and no promotion. Reporting follows the brief:
- **BUILT:** the collector and the scorer;
- **CONNECTED:** the engines ran on the closures;
- **VALIDATED and DEMONSTRATED:** neither applies to a baseline, and neither is claimed.

## 7. Limits stated before the run

- DEV-LIB is public since 2021–22 and the labels are T3-style (many classes are title-only manual readings). A miss can be a label
  problem as well as an engine problem.
- **Location lines.** For T1 rows the line ranges are the report's anchors. Some anchors cover whole functions or several
  functions; for example, fiatDAO H-01 lists 5 functions. Wide anchors make a lead easier to place, so the lead rate is an upper
  reading.
- **Fixed twins** are PR heads and may carry other merged fixes. FrankenDAO's twins are all from one sponsor repository, and so are
  fiatDAO's, so 11 pairs from 2 projects is not a project-diverse false-alarm rate.
- **Closures, not single files.** The engines see the closure. Running them file-alone, as the cycle does, would give different
  numbers. That variant is not run.
- **Prepo.** DEV-LIB needed `--optimize` for Prepo's 2 rows to compile. The engines here get no compiler settings, so Slither may
  abstain on them. That is recorded as the pipeline as it is.
