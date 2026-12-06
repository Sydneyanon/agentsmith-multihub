# SCOUT-3 pre-registration (FROZEN at push, 7 Dec 2026)

> **Status: FROZEN.** TSK settled §10 on 7 Dec 2026. The engines (§8.2) and checkers (§3) were run before any sweep. No sweep
> or other AI agent had run on any SCOUT-3 project at the freeze. `prereg.json` holds the sha256 of every frozen file. Sweeps run
> in the fixed batches of §8, each only on TSK's word.

## 1. Hypothesis

**H1.** One plain, unlensed whole-project AI sweep, ordered by free checker tags (confirmed places first), puts more known
High/Medium bug locations in its first 25 places than (a) today's engines' ranked list of 25 places and (b) 25 functions drawn
at random from the project.

**Why.** SCOUT-2's pilot (lybra): sweeps covered 21/25 known locations, against 3/25 for a top-5 scout. But "flag every function"
covered 24/25 for free, so a long list wins by length alone. The fair question is coverage **at a fixed length**, against
baselines of the same length. Checker "confirm" places were real 42% of the time against a 23% base rate (p = 0.006) but missed
17 of 30 real places: checkers may order the list, never cut it.

**Why it might not.** A sweep's first 25 places, even sorted, may be no richer than 25 random functions: the sweep reads files
in order, and the checkers confirm mostly Slither patterns. Engines rank Structural and Weirdness tips first, which may find
real places that a sweep misses.

## 2. Universe (`sample3.json`, `scripts/scout/sample3.py`, log `sample3-log.md`)

The 11 SCOUT-2 sample projects not used in the pilot (all except 2023-06-lybra). They are SCOUT-2's sealed and name-checked
projects (SCOUT-2 `prereg.md` §2, §9), unchanged. SCOUT-2's `sample.json` is read only.

| contest | lines | scope files | graded before fix | graded after fix | with a High | pool places | checkers |
|---|---|---|---|---|---|---|---|
| 2023-01-numoen | 1580 | 15 | 5 | 4 | 1 | 57 | see §3 |
| 2023-04-ens | 2825 | 18 | 4 | 4 | 0 | 95 | |
| 2023-10-party | 3170 | 10 | 7 | 7 | 1 | 109 | |
| 2023-10-real-wagmi | 2301 | 10 | 11 | 11 | 4 | 61 | |
| 2023-12-ubiquity | 2753 | 14 | 4 | 4 | 0 | 140 | |
| 2024-02-thruster | 2261 | 11 | 4 | 5 | 0 | 105 | |
| 2024-03-amphor | 2098 | 6 | 5 | 5 | 3 | 104 | |
| 2024-03-pooltogether | 1419 | 6 | 7 | 7 | 0 | 63 | |
| 2024-04-teller-finance | 2999 | 7 | 25 | 25 | 12 | 127 | |
| 2024-11-oku | 1999 | 8 | 15 | 15 | 7 | 75 | |
| 2025-07-cap | 4402 | 50 | 9 | 9 | 0 | 314 | |
| **total** | **27,807** | 155 | **96** | **96** | **28** | 1,250 | |

**2025-07-cap (settled, §10: kept).** SCOUT-2's dev-pool name check found 0 hits for every full name, but the short name `cap` had 2 hits.
`cap` is a common word; TSK has not ruled. It stays in for now. If TSK says swap, the reserve **2023-09-asymmetry** (874 lines,
13 graded locations after the fix, 5 with a High) replaces it in cap's batch slot (§8), and its project tree, pool, checkers,
engines and bundle are built before the freeze.

**Answer-key fix** (decided and run before any SCOUT-3 answer exists; no answer was read):
- **Refuse** a graded location with no lines and no functions: `grade.at` can never match it. Its findings stay as known rows
  for noise. Refused: **2023-01-numoen#L05** (M-04 "Wrong init code hash", `UniswapV2Library.sol`).
- **Title rule** for findings excluded as "no location in the report text": the identifiers named in the title
  (`scout3_lib.title_idents`), then, in order:
  1. a title function declared in exactly one in-scope file gives (that file, those functions);
  2. a title function in several files, narrowed to one file by a title contract, gives the same;
  3. no title function, but exactly one in-scope file declares a title contract or library: (that file, the finding's
     body-named functions, from DEV-LIB's parser, declared in it); if there are none, the contract's line span;
  4. anything else stays excluded.

  Added: **2024-02-thruster#L05** (M-04 "Incorrect gas claiming logic in `ThrusterPoolDeployer`", rule 3 → `claimGas`).
  Reserve only: 2023-09-asymmetry M-05 → `VotiumStrategy.sol`, the whole contract span (rule 3, no body function). That is a
  lenient location; it applies only if asymmetry swaps in.
- Nothing else changed: 96 → 96 graded locations (−1 refused, +1 added).

## 3. Checkers (no AI; run before any sweep, and never shown to a sweep)

`scripts/scout/run-checkers3.sh` runs, per project, `engines-universe.mts` (SCOUT-1) and then `scout2-checkers.mts` (SCOUT-2,
unchanged): Slither on every in-scope unit, and RULES-1 (Medusa) on every non-abstract contract in scope. Tools run only through
the verified image. The outputs go to `checkers/<contest>-checkers.json` at the freeze, and their sha256 goes into `prereg.json`.

Run on 6 Dec 2026 (no AI, no answer read); outputs are in `checkers/` (11 files, 2.2 MB):

| contest | scope files | units resolved | Slither ran | RULES-1 ran / tried | confirm signals | kill signals |
|---|---|---|---|---|---|---|
| 2023-01-numoen | 15 | 15 | 15 | 4 / 4 | 358 | 1 |
| 2023-04-ens | 18 | 13 | 13 | 2 / 9 | 16 | 0 |
| 2023-10-party | 10 | 10 | 10 | 5 / 6 | 260 | 13 |
| 2023-10-real-wagmi | 10 | 10 | 9 | 2 / 2 | 181 | 0 |
| 2023-12-ubiquity | 14 | **0** | **0** | 5 / 8 | **0** | 0 |
| 2024-02-thruster | 11 | 10 | 10 | 9 / 9 | 693 | 0 |
| 2024-03-amphor | 6 | 2 | 2 | 2 / 3 | 0 | 0 |
| 2024-03-pooltogether | 6 | 2 | 2 | 3 / 3 | 0 | 0 |
| 2024-04-teller-finance | 7 | 7 | 7 | 5 / 5 | 532 | 0 |
| 2024-11-oku | 8 | 8 | 6 | 4 / 6 | 32 | 23 |
| 2025-07-cap | 50 | 17 | 16 | 11 / 11 | 13 | 0 |

- **Ubiquity:** no in-scope closure resolves. Its `src/...` imports are not in the snapshot, so it has no Slither unit and no
  confirm signal, and its SWEEP order equals the raw order.
- **Amphor and pooltogether:** no confirm signal at all, so the sort can only move kill places down. They have no kill
  places either.
- **Cap:** Slither covers 16 of 50 files.
- **Engines.** The engines use the same universes (§8.2), so ubiquity's ENGINES list will be empty and padded entirely with
  random pool draws.
- (The first ubiquity run stopped because `engines-universe.mts` writes no folder when nothing resolves. `run-checkers3.sh`
  now creates the folder first; the re-run is the one recorded.)

## 4. Arms and lists

| list | what | AI |
|---|---|---|
| **SWEEP** | One plain unlensed whole-project sweep per project: `prompts/task-template-PLAIN.md` (SCOUT-2's, byte-identical), dispatched with `prompts/dispatch-template.txt` (SCOUT-1/2's, byte-identical), token cap 150,000. The bundle equals SCOUT-2's PLAIN1 bundle: same TASK.md, scope.txt and project tree hashes (`bundles-sweep3.json`). Same model and settings as SCOUT-1/2. | yes |
| SWEEP order | `scout3_lib.order_sweep`: the sweep's items become places (SCOUT-2's `build_union` on the one list, SCOUT-1's place rule); each place is tagged by SCOUT-2's `entry_tag` (confirm if any member is, else kill if any member is, else no-signal); stable sort: confirm, then no-signal, then kill. Within a tag, the sweep's own order. Nothing is removed. No checker file means every place is no-signal. | no |
| **ENGINES** | Today's engines' ranked list of places (`engines_list.py`): SCOUT-1 arm E's ranking (`engines_top5.py`, imported), not cut at 5. Its first 5 equal arm E's answer (checked on lybra). If it holds fewer than N places, it is **padded** to N with places drawn uniformly (seed 20261206) from the function pool minus places already listed; the shortfall is reported. | no |
| **RANDOM** | N places drawn uniformly without replacement from the function pool (seed string `20261206:<contest>:<N>:<draw>`); the whole pool when it is smaller than N. | no |
| SWEEP_RAW | Secondary: the SWEEP places in the sweep's own order, to measure what the sort adds. | no |

**Function pool** (`pools3.json`, `scout3_pools.py`): every function, modifier, constructor, fallback and receive declared in
the in-scope files (comment- and string-free regex with body spans, `scout3_lib.declarations`), one place per (file, name).
On lybra it gives 264, the post-hoc count. It covers every graded location of the 11 projects.

The SCOUT-1-style top-5 control is not run. A list shorter than N (SWEEP, or a pool smaller than N) is used whole. SWEEP is never
padded, which counts against SWEEP.

## 5. Grading (`scripts/scout/grade3.py`)

- **Match.** SCOUT-1's rule unchanged (`grade.at`): same normalised file AND (line ranges intersect OR the normalised function is
  one of the location's functions). A place covers a location when one of its member items is AT it.
- **Parsing.** SCOUT-2's `parse_anomalies`: strict (last json block with `anomalies`), else salvage, else none. An answer with no
  items is graded as an empty list. It is not re-run.
- **Metric.** Per graded location and list: covered within the first N places, for N = 10, 25 and 50.
- **Graded set.** Only whole completed batches (§8). A batch is complete when each of its projects has a SWEEP answer file.

## 6. Decision

**PRIMARY at N = 10 (TSK, 7 Dec; the draft said 25): two one-sided tests, Holm at family alpha 0.05** (the smaller p against 0.025; only if it is rejected, the
larger against 0.05).
- **T_ENG: SWEEP vs ENGINES.** Exact one-sided McNemar, paired per graded location: b = ENGINES only, c = SWEEP only,
  p = P(X ≥ c), X ~ Bin(b + c, ½). It passes iff it is rejected under Holm AND c > b.
- **T_RND: SWEEP vs RANDOM.** A Monte Carlo test against the random list's whole distribution:
  - S = the number of graded locations SWEEP covers in its first 10 (all graded projects);
  - X_d = the number covered by random draw d (each project its own draw), for d = 0 … 9,999;
  - p = (1 + #{d : X_d ≥ S}) / 10,001.

  It passes iff it is rejected under Holm AND S > mean(X).

  **Why this and not one fixed-seed draw.** RANDOM is a distribution, not one list. A single draw adds luck to the baseline in
  either direction, and a McNemar on it answers "did SWEEP beat this one draw". The Monte Carlo p is the chance that a
  uniformly random list of the same length covers at least as many known locations as SWEEP did, which is the question. It keeps
  the within-project dependence between locations, because a draw covers a project's locations jointly. The smallest reachable p
  (about 1e-4) is far below 0.025. Draw 0 as a fixed paired list is reported as a secondary.

**PASS iff T_ENG and T_RND both pass.** Anything else is FAIL. Failures are kept.

**Minimum for a verdict: 2 complete batches (6 projects, since batches run in the fixed order; §8).** With fewer, the result is reported as
**DESCRIPTIVE ONLY**, with no PASS or FAIL.

**Power (sketch).** Over about 96 locations.
- **RANDOM's exact expectation on the 11 projects** (pools and key only, no answer): 17.3, 37.9 and 62.7 of 96 locations at
  N = 10, 25 and 50.
- The pools are small: 57–314 places, median 104. So 25 random functions already cover about 39% of the locations, and SWEEP
  must cover clearly more than about 46 at N = 25 to beat RANDOM.
- At N = 50, RANDOM takes most of the small pools. On lybra (dry run, §9), the engines covered 6 of 24 in their first 25 places, and
RANDOM's expectation was 3.7. A sweep that covered half the locations in its first 25 would give large discordant counts. A
sweep whose top 25 is no richer than its whole list's average would not.

## 7. Secondary (reported, no decision)

- The same two tests at N = 10 and N = 50 (unadjusted).
- RANDOM: the Monte Carlo mean next to the exact hypergeometric expectation, and draw 0 as a fixed paired list (McNemar).
- **What sorting adds.** SWEEP vs SWEEP_RAW at each N: McNemar, two-sided and one-sided.
- **Whole lists** (descriptive, as SCOUT-2): the coverage of the whole SWEEP list, the whole pool ("flag every function") and
  the whole engines list; noise as unmatched places and items per 1,000 in-scope lines (median over projects; SCOUT-2's known-row
  rule).
- **Checker tags vs truth** on SWEEP places (confirm / no-signal / kill × true / unmatched; one-sided Fisher for confirm).
- **Other.**
  - High-only coverage at N = 25.
  - Projects where SWEEP covers more than ENGINES at N = 25, against fewer: a sign test (clustering check).
  - Engines shortfall per N.
  - Parse modes.
  - Tokens per sweep, with attempts over 200k flagged.

The report keeps BUILT / CONNECTED / VALIDATED / DEMONSTRATED apart. A PASS is VALIDATED on development data, not DEMONSTRATED.

## 8. Procedure, batches and stop rule

1. **Freeze.** TSK settles §10. Rebuild with `sample3.py`, `scout3_pools.py` and `build_bundles3.py … 150000`: they must give
   the hashes in `prereg.json`. Commit the checker and engines outputs.
2. **Engines first (no AI).** The parent runs `scripts/scout/run-engines3.sh` on the 11 projects. It reuses the checkers'
   universes, then runs the Phase B collector unchanged, then `engines_list.py`. The `<contest>-ENGINES.json` files are
   committed, with their sha256 in `prereg.json`, before the push.
3. **Batches.** The batch order is fixed now: the projects are sorted by name, shuffled with `random.Random(20261206)`, and cut
   into batches of 3. The last batch takes the remainder. If asymmetry replaces cap, it takes cap's slot.

   | batch | projects | expected tokens |
   |---|---|---|
   | 1 | 2024-03-pooltogether, 2024-03-amphor, 2023-01-numoen | ~450k |
   | 2 | 2025-07-cap, 2023-10-real-wagmi, 2023-10-party | ~450k |
   | 3 | 2024-04-teller-finance, 2024-02-thruster, 2023-12-ubiquity | ~450k |
   | 4 | 2023-04-ens, 2024-11-oku | ~300k |

   - **After each batch,** the answers (`answers/<contest>-SWEEP.md`, each final message verbatim) and their usage
     (`raw/usage.tsv`) are saved and pushed. **There is no grading between batches.**
   - **The next batch starts only on TSK's word.**
   - There are no retries, except an infrastructure failure with no answer; that retry is logged.
4. **Stop rule.**
   - If TSK stops early, the experiment is graded on the **completed batches only**: whole batches, each project's sweep
     finished. The pass rule is the same.
   - The report states how many batches and projects ran.
   - **Fewer than 2 complete batches: DESCRIPTIVE ONLY.** Batches run in the fixed order, so 2 batches means 6 projects.
   - Hard ceiling: dispatching stops when the run total reaches **2.2M tokens**. A batch already dispatched finishes.
5. **Grade** (on TSK's word, once dispatching has ended):

   ```
   python3 -I scripts/scout/grade3.py eval/brief/SCOUT-3/sample3.json eval/brief/SCOUT-3/bundles-sweep3.json \
       eval/brief/SCOUT-3/pools3.json eval/brief/SCOUT-3/answers eval/brief/SCOUT-3/checkers eval/brief/SCOUT-3/engines \
       eval/brief/SCOUT-3/raw/usage.tsv eval/brief/SCOUT-3/result.json
   ```

   Results are written only on TSK's word.

## 9. Cost and dry runs

- **AI.** 11 sweeps at a cap of 150k: about **1.65M tokens** (range 1.4–1.9M). The SCOUT-2 pilot's lens sweeps on lybra averaged
  163k each (the cap is a request, not a hard stop). That is about 450–500k per batch of 3. Nothing else uses AI.
- **Checkers and engines.** CPU only.
- **Engines dry run (lybra, the pilot project; not part of SCOUT-3).**
  - The collector ran on all 21 units: 200 tips, 106 places.
  - The first 5 places are identical to SCOUT-1 arm E's `engines_top5.py` answer.
  - Coverage of lybra's 24 matchable locations: N = 5: 2, N = 10: 2, N = 25: 6, N = 50: 17; the whole list covers 20.
  - RANDOM's expectation: 1.5, 3.7 and 7.0 at N = 10, 25 and 50.
  - No padding was needed.
- **Tests.** `scripts/scout/test_grade3.py`, synthetic data only.

## 10. Settled by TSK before the freeze (7 Dec 2026)

1. **Primary N = 10**, not 25. At N = 25 the small pools let RANDOM cover about 39% by itself. N = 25 and N = 50 are reported as
   secondaries, with the same tests and no decision.
2. **`2025-07-cap` stays.** Its 2 short-name hits in the dev-pool check are taken as the common word. The asymmetry reserve and
   its M-05 location are not used.
3. **ENGINES lists shorter than N are padded** with seeded random pool draws (§4).
4. **A project whose engines produced no place at all is left out of T_ENG only.** It stays in T_RND and every secondary.
   From `engines/status.tsv` that is ubiquity (the collector failed: no closure resolves), amphor (0 places) and pooltogether
   (0 places). The rule is `grade3.py`: an empty or missing engines list is set to None. TSK named ubiquity; the same rule
   covers the other two, whose lists would otherwise be pure random padding.

ENGINES lists frozen in `engines/` (from `run-engines3.sh`, run before any sweep). Places per project: numoen 23, ens 6,
party 46, real-wagmi 17, ubiquity -, thruster 51, amphor 0, pooltogether 0, teller 53, oku 25, cap 2.

## 11. Limits (stated before results)

- **Contamination.** The contests are public, dated 2023–2025, and inside the model's training window. Recall helps SWEEP only;
  the baselines use no model.
- **Weak labels.** Only documented High/Medium locations count. Noise is an upper bound.
- **Clustering.** Teller (25) and oku (15) hold 42% of the locations; the sign test is the check.
- **Location rule.** Sherlock and Code4rena reports link lines differently. Locations given only by a function name are matched
  by that name in any overload.
- **Order inside a tag.** Within a tag, the order is the sweep's reading order, which roughly follows file order. A project's
  first files can fill the top 25.
- **Checker reach.** Files with unresolved closures get no Slither signal, and RULES-1 ran on few contracts (§3).
- **One sweep per project.** A sweep's variance between runs is not measured.
- **Batches.** A stop after 2 or 3 batches lowers power. Batch membership was fixed by a seed, not chosen.
