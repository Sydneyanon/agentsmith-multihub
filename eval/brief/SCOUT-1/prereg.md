# SCOUT-1 pre-registration (frozen 2026-12-06)

> **Status.** Frozen. `prereg.json` pins the sha256 of every frozen file. Committed and pushed before any scout is dispatched and
> before arm E is run on any sample project. TSK approved the run ("Yes go for it", 2026-12-06; decision 31 approved SCOUT-1).
>
> **Choices settled at freeze (main session, before any graded data):**
> - The primary arm is **M**, the merge of the three scouts (option (a) of the draft). E vs S3 stays a secondary.
> - **`dev-pool-used` check: done.** With TSK's permission, the main session compared the 13 contest names and their short
>   names (11 sample, practice, tally) against the files under `eval/dev-pool/`, printing only per-name match counts. Result:
>   0 matches for every name. The folder does hold readable contest references (Code4rena and Sherlock), so the check was not
>   vacuous.
> - Velodrome's pre-contest audit PDFs stay in its project folder: the original contestants had them.
> - Token cap per scout: 150,000 (`build_bundles.py` argument). Bundles built to `scout-bundles/`; their `bundles.json` is
>   identical to the dry run's.

## 1. Hypothesis

**H1.** On whole, mid-size contest projects, AI scouts that read the code rank a known High/Medium bug location into their top
5 more often than today's engines (arm E). The scouts are given:
- the folder;
- the folder plus a fact map;
- the folder, the map and a technique checklist.

Their three lists are merged.

**Why it might work.**
- Engines rank by pattern, so one Structural pattern can fill E's whole top 5. On the practice project, E's top 5 was one
  reentrancy result repeated over 5 functions, and it hit 0 of 8 locations.
- Scouts can rank by consequence.

**Why it might not work.**
- A whole project is a lot to read. Scouts may stay on the surface.
- Many 2021-22 contest bugs are protocol logic that a top 5 rarely reaches.

**Power.** The test is the exact two-sided McNemar over about 94 locations. It reaches p < 0.05 only with a clearly one-sided
split of the discordant locations, for example:
- 6–0 gives p = 0.031;
- 8–1 gives p = 0.039;
- 10–2 gives p = 0.039;
- 15–5 gives p = 0.041.

## 2. Universe and sample

`sample.json` and `sample-proposal.md` (`scripts/scout/sample.py`):
- 11 public contest projects, 2021-2022, 23,181 in-scope lines;
- 94 graded locations, from 121 High/Medium findings;
- `2022-02-foundation` is the practice project and is not graded.

Sealed check: 0 matches. Reservation checks: 0 hits. Gaps are listed in the proposal. The `dev-pool-used` check was run by the main session
before the push: 0 matches (see the status note).

## 3. Arms

Every scout gets a read-only folder built by `scripts/scout/build_bundles.py`. It contains `TASK.md`, `scope.txt` and `project/`:
the repository at the audited commit, plus its dependency closure from `scripts/scout/project_deps.py`. Scouts may not use the
web, run anything or write files (`prompts/dispatch-template.txt`).

| arm | gets | prompt |
|---|---|---|
| E | no model; today's engines, ranked by `hints.py`, top 5 places (`E-arm.md`) | none |
| S1 | `project/`, `scope.txt` | `prompts/task-template-S1.md` |
| S2 | S1 + `MAP.md` (`scripts/scout/build-map.mts`) | `prompts/task-template-S2.md` |
| S3 | S2 + `CHECKLIST.md` (`tools/CHECKLIST.md`) | `prompts/task-template-S3.md` |
| M | **derived, not asked:** the merge of S1, S2 and S3 | none |

All scout arms give the same answer: one fenced JSON block, `{"suspects": [5 × {rank, file, contract, function, lines, class,
reason}]}`. All three use the same model and settings, and none sees another scout's answer.

**Merge rule for M** (`grade.py` `merge()`):
1. **Place.** A suspect's place is (file, function). A suspect with no function uses (file, line range) and joins another
   function-less suspect in the same file if the ranges overlap. Within one scout's list, only the first suspect at a place
   counts.
2. **Votes.** Votes are the number of scouts (0-3) with that place in their first 5. Best rank is the lowest rank any scout gave
   it.
3. **Order.**
   - votes, most first;
   - then best rank, lowest first;
   - then sum of ranks, lowest first;
   - then the scout that gave the best rank, in the order S3, S2, S1;
   - then that scout's list order.
4. **Fields.** Each place is shown with the suspect fields from the scout that gave its best rank. The first 5 places are M's
   answer.

## 4. Grading (`scripts/scout/grade.py`)

**Location match.** The matching functions are copied unchanged from HUNTER-2's `grade.py`: `norm_file`, `norm_fn`, `rng`,
`at` and `mcnemar`. A suspect is AT a known location when:
- its normalised file equals the location's file; and
- either its line range intersects one of the location's line ranges, inclusive, or its function, as the text before "(" and
  after the last "." or "::", is one of the location's functions.

**Answer parsing.**
- In a scout message, the answer is the last fenced `json` block that is an object with a `suspects` list. Its first 5 objects,
  in list order, are ranks 1-5; the `rank` field is not trusted.
- If there is no such block, the arm answered with no suspects.
- If there is no answer file, the arm did not answer.

**hit@k.** A location is hit at k when any of the arm's first k suspects is AT it.

**False suspects.** Suspects among the first 5 that are AT no known row of the contest. Graded, identifier-only and excluded rows
all count as known.

**Complete pairs only.** A location enters a test only when both arms answered. M has answered only when all three scouts
answered.

## 5. Decision

**PRIMARY.** hit@5, **M vs E**, using the exact two-sided McNemar over all graded locations of the sample projects.
- b = locations E hits and M misses.
- c = locations M hits and E misses.
- **PASS iff p < 0.05 and c > b.** Anything else is FAIL. Failures are kept.

**SECONDARY** (reported, no decision):
- hit@3, M vs E;
- hit@5 and hit@3, S3 vs E;
- hit@5 for S1 vs S2, S2 vs S3 and S1 vs S3. Each pair is compared on the same locations, so the tools' effect is measured on
  the same bugs;
- false suspects per arm (E, S1, S2, S3, M);
- **clustering check:** the number of projects where M hits more locations than E against the number where it hits fewer, with
  an exact sign test. A PASS driven by one or two projects is called out in the result;
- descriptive tables: hits by severity (High-only locations), map fidelity (text-fallback files), and tokens per scout.

The result is reported as BUILT / CONNECTED / VALIDATED / DEMONSTRATED. A PASS here is VALIDATED on development data only. It is
not DEMONSTRATED until it is replicated on a fresh sample.

## 6. Procedure, stop rule and token cap

1. **Freeze.** Copy this draft to `prereg.md`. Write `prereg.json` with the sha256 of:
   - `sample.json`, `tools/CHECKLIST.md`, `prompts/*`, `E-arm.md`;
   - `scripts/scout/{grade.py, engines_top5.py, engines-universe.mts, phase-b-collect.mts, build_bundles.py, build-map.mts,
     map-lib.ts, slither_facts.py, project_deps.py}`;
   - every `MAP.md` and `bundles.json`. The maps are built and hashed before the push; they hold no finding. They quote
     third-party code (names, conditions), so only their hashes go in the repository; the files stay in the scratchpad.

   Commit and push. Nothing below happens before the push.
2. **E first.** It needs no tokens. Run the three E steps for each project and write `answers/<contest>-E.json`. E is fixed before
   any scout runs.
3. **Scouts.** Dispatch in `bundles.json` `dispatch_order`: a seeded shuffle of the projects, with the 3 scouts of one project
   together, so at most 3 run at once. Each final message is saved verbatim as `answers/<contest>-<arm>.md`.
   - No retries, except for an infrastructure failure where no answer was produced. That retry is logged.
4. **Per-scout token cap: 150k.** The task file tells the scout to stay within about 150,000 tokens. A sub-agent cannot be cut
   off exactly, so:
   - an answer that arrives is graded as given;
   - tokens per attempt are recorded;
   - attempts over 200k are flagged in the result.
5. **Stop rule.** Stop dispatching new projects once the scouts' total reaches **5.5M tokens**. Projects already dispatched
   finish. Projects that do not have all three scout answers are left out of every M test and listed.
6. **Grade.** `python3 -I scripts/scout/grade.py eval/brief/SCOUT-1/sample.json eval/brief/SCOUT-1/answers eval/brief/SCOUT-1/result.json`.
   Results are written only on TSK's word.

## 7. Cost estimate

- **Scouts.** 33 attempts (11 projects × 3).
  - Reference point: FEEDER-1 arm A averaged about 92k tokens to read one file and its imports.
  - A whole project of 500-4,500 lines plus a 1.5-12.6k-token map is expected to cost **100-150k per attempt**.
  - That gives **3.3-5.0M tokens**. HUNTER-2 used 2.71M.
- **Ceiling.** The 150k cap and the 5.5M stop rule bound the run. TSK was told 3-5M.
- **Arm E.** No model tokens. It takes CPU time only: about 2-6 s per file through the runners (about 1 minute for the 17-file
  practice project).

## 8. Limits (stated before results)

- **Contamination favours the scouts.** These contests and their reports are public and older than the model's training data. A
  scout may recall a finding instead of finding it. E cannot. A PASS is therefore an upper bound on the scouts' advantage.
  Replication on contests dated after the model's cutoff is not possible under the ≤2025 data line.
- **Weak labels.** The graded locations are the documented H/M findings only. A real bug that was not reported counts as a false
  suspect.
- **Locations are not independent.** 41% of locations come from two projects. The sign test (§5) is the check.
- **Partial map fidelity.** 17 of the 117 in-scope files have a text-fallback map (marginswap and defiProtocol). Their facts are
  less exact.
- **Practice-informed tools.** The map and checklist were adjusted on foundation (`tool-fit.md`), not on the sample.
- **Weak engine ranking.** E's ranking was kept as it exists, including the weakness seen in practice. Improving E is a
  different experiment.
