# SCOUT-2 pre-registration — DRAFT (not frozen, not pushed, nothing run)

> **Status: DRAFT.** Built on branch `claude/scout-2` (local) from SCOUT-1's result (`2806ddd`) and TSK decision 32. No scout, rank
> agent, control agent or checker has been run on any sample project. TSK settled the draft's open choices (§11), and the
> dev-pool name check (§9a) has been run. Freezing means: run the remaining pending steps (§9), copy this file to the frozen `prereg.md` without the DRAFT banner, fill `prereg.json`, commit and push.
> Nothing in §8 happens before the push.

## 1. Hypothesis

**H1 (coverage).** On whole, mid-size contest projects, four AI sweeps that each go function by function through one lens and list
every oddity, unranked, put a known High/Medium bug location on their combined list more often than SCOUT-1's best plain scout
puts it in its top 5. And they do it without drowning the list in noise.

**H2 (lens effect).** The four lens sweeps together cover more known locations than four independent unlensed sweeps (PLAIN)
with the same format and limits. This separates "split lenses" from "four times the reading".

**Why it might work.** SCOUT-1: the scouts beat the engines (hit@5 49 vs 18 of 94), but the three scouts looked at the same
places (merging three gave 49 against 48 for the best one). A top 5 also caps coverage at about half the known locations. An
unranked sweep removes the cap, and split lenses push each sweep to different code.

**Why it might not.** A sweep may stay shallow: many oddities, few real ones. The lenses may still converge on the same hot
functions. A larger list is only useful if a later step can order it; the rank step (secondary) measures that.

**Power.** Two exact one-sided McNemar tests over about 121 locations, Holm-corrected: the first test is compared with 0.025.
Examples of one-sided p:
- 5–0: 0.031 (not enough at 0.025); 6–0: 0.016;
- 8–1: 0.020; 10–3: 0.046; 15–6: 0.039; 20–10: 0.049.

P2 (lens vs PLAIN) will likely have small discordant counts, because both arms sweep; only a clear split will show.

## 2. Universe and sample (`sample.json`, `scripts/scout/sample2.py`)

The rules are fixed in `sample2.py`'s docstring and copied into `sample.json` → `rules`. In short:

1. **Candidates.** Public Code4rena and Sherlock contests of 2023–2025. A candidate's report must be public, dated 2025-12-31 or
   earlier, and must name the audited commit. 237 Code4rena and 112 Sherlock slugs were tried. Before any file was fetched, each was
   checked:
   - the blind-half rule on the contest and report repositories;
   - `scripts/scout/scout2-precheck.mts`: `project-check.ts` minus its one forbidden source.

   45 Code4rena and 23 Sherlock contests passed. Of these:
   - 48 had a public report, and 46 of those a public contest repository;
   - 6 were dropped because their report names no audited commit;
   - 3 because they have no Solidity in scope.

   37 went on to the size and location rules: 15 failed on size, 5 had fewer than 4 graded locations, and 17 were eligible.
   No eligible contest shared a sponsor with another.
2. **Not used before.** CHECKLIST-PILOT, FEEDER-1, HUNTER-2 and SCOUT-1 used only DEV-LIB's 2021–22 contests. `prior_contest_hits` is
   0.
3. **Labels.** DEV-LIB's own `parse_reports.py` and `locate.py` (41ef08a), run unchanged on the reports:
   - 472 High/Medium findings;
   - location tiers: report-lines 381, report-file 24, report-identifier 16, none 51.

   Graded: report-lines and report-file rows in scope. Rows at the same file and function set are one location (SCOUT-1's rule).
4. **Scope.** The contest's own in-scope list: `scope.txt` (Code4rena 2024), else the README's scope section.
5. **Size.** wc -l of the scope files between 450 and 5,000, and at least 4 graded locations.
6. **Selection.**
   - One contest per sponsor.
   - A seeded shuffle (20261207) within each report year.
   - Round-robin over 2023/2024/2025 up to 12 projects.

**Sample: 12 projects, 121 graded locations (35 with a High), 135 findings, 30,851 in-scope lines.**

| contest | platform | audited commit | commit date | report date | scope files | lines | graded locations (High) | findings | identifier-only | excluded |
|---|---|---|---|---|---|---|---|---|---|---|
| 2023-01-numoen | code4rena | 2ad9a73d79 | 2023-01-26 | 2023-03-03 | 15 | 1580 | 5 (1) | 6 | 1 | 0 |
| 2023-04-ens | code4rena | 45ea10bacb | 2023-04-14 | 2023-08-31 | 18 | 2825 | 4 (0) | 4 | 2 | 1 |
| 2023-06-lybra | code4rena | 7b73ef2fbb | 2023-06-26 | 2023-08-21 | 21 | 3044 | 25 (7) | 29 | 0 | 2 |
| 2023-10-party | code4rena | b23c65d62a | 2023-11-02 | 2024-01-10 | 10 | 3170 | 7 (1) | 8 | 0 | 1 |
| 2023-10-real-wagmi | sherlock | b33752757f | 2023-10-16 | 2023-11-27 | 10 | 2301 | 11 (4) | 12 | 0 | 0 |
| 2023-12-ubiquity | sherlock | d9c39e8dfd | 2024-01-02 | 2024-02-28 | 14 | 2753 | 4 (0) | 4 | 0 | 0 |
| 2024-02-thruster | code4rena | 3896779349 | 2024-02-19 | 2024-03-28 | 11 | 2261 | 4 (0) | 4 | 0 | 1 |
| 2024-03-amphor | sherlock | 6c797025ff | 2024-03-13 | 2024-04-30 | 6 | 2098 | 5 (3) | 5 | 0 | 0 |
| 2024-03-pooltogether | code4rena | 480d58b9e8 | 2024-03-04 | 2024-04-04 | 6 | 1419 | 7 (0) | 7 | 1 | 1 |
| 2024-04-teller-finance | sherlock | defe55469a | 2024-04-24 | 2024-06-27 | 7 | 2999 | 25 (12) | 28 | 0 | 1 |
| 2024-11-oku | sherlock | ee3f781a73 | 2024-12-06 | 2025-01-29 | 8 | 1999 | 15 (7) | 18 | 0 | 1 |
| 2025-07-cap | sherlock | 2bd34fa369 | 2025-07-12 | 2025-08-26 | 50 | 4402 | 9 (0) | 10 | 0 | 0 |
| **total** | | | | | 176 | 30,851 | **121 (35)** | 135 | 4 | 8 |

**Reserves.** In selection order, these replace a project only if it fails a pending check (§9):
- 2023-09-asymmetry
- 2023-11-panoptic
- 2024-01-napier
- 2024-02-althea-liquid-infrastructure
- 2024-03-dittoeth

**Concentration.** Lybra (25) and teller-finance (25) hold 41% of the locations, so the clustering check (§6) is kept.

**Sealed check (hash only, SCOUT-1's method).**
- 2,048 `.sol` files of the eligible projects' trees were hashed.
- They were compared against 70 hashes (pairs rule) and 74 hashes (wide rule) from `eval/brief/Q-017/heldout-manifest.json` and
  `eval/brief/N-12/heldout-2-manifest.json`.
- **0 matches** under either rule.
- Name-token hits on in-scope paths: 0.

## 3. Arms

Every agent gets a read-only folder built by `scripts/scout/build_bundles2.py`. It holds `TASK.md`, `scope.txt` and `project/`:
the repository at the audited commit plus its dependency closure (`scripts/scout/project_deps.py`, SCOUT-1's, unchanged).

There is no MAP.md and no CHECKLIST.md: SCOUT-1 showed they add nothing. No web, no running anything, no writing
(`prompts/dispatch-template.txt`, SCOUT-1's, byte-identical). Same model and settings for every arm. No agent sees another
agent's answer, except RANK, which sees the union.

| arm | what | prompt | answer |
|---|---|---|---|
| MONEY | sweep, lens: money flows | `prompts/task-template-MONEY.md` | `{"anomalies": [{file, contract, function, lines, what, lens}]}`, no limit |
| PERMS | sweep, lens: permissions and setup | `prompts/task-template-PERMS.md` | as MONEY |
| MATHS | sweep, lens: maths and rounding | `prompts/task-template-MATHS.md` | as MONEY |
| ORDER | sweep, lens: order of steps and edge cases | `prompts/task-template-ORDER.md` | as MONEY |
| U | **derived, not asked:** the union of the four lens lists | none | |
| PLAIN1–4 | four independent unlensed sweeps, same format, limits and cap as the lens sweeps; one neutral prompt ("list every oddity") | `prompts/task-template-PLAIN.md` (all four) | as MONEY, `"lens": "plain"` |
| P | **derived, not asked:** the union of the four PLAIN lists (same union rule) | none | |
| RANK | orders the union (`UNION.json`), may not drop an entry | `prompts/task-template-RANK.md` | `{"order": [ids]}` |
| CTRL | SCOUT-1's S1 prompt verbatim, top 5, code only | `prompts/task-template-CTRL.md` (= SCOUT-1 `task-template-S1.md`, sha256 `e1d921ab…`) | SCOUT-1's `suspects` block |

Token cap per agent: 150,000, the same as SCOUT-1. It is filled into `{TOKEN_CAP}`.

**Union** (`scout2_lib.build_union`). Entries are places, using SCOUT-1's place rule:
- (file, function);
- or (file, line range) for an item with no function, joining an overlapping function-less entry of the same file.

Entries are numbered U001… in the order first met, reading the arms MONEY, PERMS, MATHS, ORDER and each list in order. Every item
stays a member of its entry; nothing is deleted. `UNION.json` shows id, file, function, line ranges and the notes (lens + what).
The PLAIN union P is built the same way from PLAIN1–4. RANK sees only U, never P or CTRL.

**Checkers** (`scripts/scout/scout2-checkers.mts`, no AI). They run on each sample project before any agent, and no agent sees them.
- **Slither.** Every in-scope unit, through the Phase B collector's exact `runSlither` call, verified tools image, sandbox,
  offline.
- **RULES-1.** Every non-abstract contract in scope: `selectRules`; when the constructor binds and a rule applies, `runRules` with
  Medusa and `DEFAULT_CAMPAIGN`.

Tags on items, fixed here (`scout2_lib.item_tag`):
- **confirm:** a Slither High/Medium detection, or a broken RULES-1 rule, in the item's file, overlapping its lines or naming its
  function.
- **kill:** a held RULES-1 rule naming the item's function, when the rule class's cue word is in the item's `what`
  (`KILL_CUES`).
- **no-signal:** anything else.

An entry takes `confirm` if any member does, else `kill` if any member does. Checkers never remove an item; their effect is
measured separately (§6).

## 4. Grading (`scripts/scout/grade2.py`; SCOUT-1's `grade.py` imported, byte-identical)

**Location match.** SCOUT-1's rule exactly (`grade.at`):
- the normalised file is equal; and
- either the line ranges intersect (inclusive) or the normalised function is one of the location's functions.

An item is **true** if it is AT any known row of its contest. Graded, identifier-only and excluded rows all count. Otherwise it is
**unmatched**.

**Parsing.**
- **Sweeps (lens and PLAIN).** The last fenced json block with an `anomalies` list. If there is none, the items are salvaged from the text after
  the last `"anomalies"` key: every decodable object with a `file` is kept, so a list cut off mid-item loses only the broken item.
  If neither works, there are no items. The parse mode is recorded.
- **CTRL.** SCOUT-1's `read_answer` (first 5 suspects).
- **RANK.** The last `order` list. Unknown or repeated ids are ignored, and ids left out are appended in union order. With no
  parsable order, union order is used.
- **Missing answers.** No file means the arm did not answer.

**Complete pairs.** A location enters P1 only when all four lens sweeps and CTRL answered, and P2 only when all four lens and all
four PLAIN sweeps answered. A project missing one of them is left out of that test and listed.

## 5. Decision

**PRIMARY: two coverage tests, Holm-corrected at family alpha 0.05.** For each graded location:
- U = some item of the four lens lists is AT it;
- P = some item of the four PLAIN lists is AT it;
- C = one of CTRL's first 5 suspects is AT it.

The two tests:
- **P1:** U vs C, with b = C only and c = U only.
- **P2:** U vs P, with b = P only and c = U only.

Each test is the exact one-sided McNemar: p = P(X ≥ c), with X ~ Bin(b + c, ½). Holm: the smaller p is compared with 0.025;
only if that test is rejected is the larger p compared with 0.05. A test **passes** iff it is rejected under Holm AND c > b
(`grade2.holm`).

**CO-PRIMARY GUARD: noise.**
- **Measure.** Applies to the lens union U. Per project, unmatched union entries (places with no member AT a known row) per 1,000 in-scope lines (wc -l).
- **Ceiling.** The guard holds when the median over the projects in the test is **≤ 30**.
- **Why 30.** That is one unmatched place per 33 lines. The sample's in-scope code has a median of 49 function, modifier and
  constructor declarations per 1,000 wc lines (range 37–91, interfaces included; counted on the scope files before any run). So
  30 is about 0.6 false places per declared function.
- A list that flags most functions falsely is not a lead list but a re-read of the code, and it buys nothing over handing the
  hunter the whole project.
- Measuring in places rather than raw items avoids penalising the four lenses for pointing at the same function. The item count
  is reported too.

**PASS iff P1 passes AND the noise guard holds.** Anything else is FAIL, and failures are kept.

**LENS-EFFECT:** "confirmed" iff P2 passes, else "not confirmed". It says whether the lenses beat the same amount of unlensed
reading. It does not change the verdict, and it is reported next to it.

## 6. Secondary (reported, no decision)

**Rank vs control.**
- hit@5 and hit@10 of RANK vs CTRL hit@5: exact McNemar, two-sided and one-sided, on projects where RANK, CTRL and all four
  sweeps answered.
- RANK hit@1/3/5/10/20.

**Per-lens contribution.**
- Locations each lens covers, and those only it covers.
- Pairwise Jaccard of covered locations.
- Union entries with members from 2 or more lenses: the overlap.
- `outside` items and parse modes.

**Noise in items** (not only places), per project.

**Noise, lens vs PLAIN.**
- The PLAIN union's noise, by the same measure: unmatched places per 1,000 lines, and items.
- Per project, lens noise lower vs higher than PLAIN noise: exact sign test, and the medians on the same projects.
- Mean pairwise Jaccard of covered locations among PLAIN1–4 against the mean among the four lenses: do lenses overlap less
  than repeated unlensed sweeps?

**Checker tags vs truth** on union entries:
- confirm: precision, recall and base rate, with a one-sided Fisher exact test (are confirmed entries true more often?);
- kill: share of killed entries that are unmatched, true entries killed, one-sided Fisher;
- entries on files where Slither ran, counted apart.

**Other.**
- **Clustering check.** Projects where U covers more than C vs fewer: exact sign test. A PASS driven by one or two projects is
  called out.
- **High-only coverage**, U vs C.
- **Tokens per arm** (`raw/usage.tsv`), with attempts over 200k flagged.

The result is reported as BUILT / CONNECTED / VALIDATED / DEMONSTRATED. A PASS is VALIDATED on development data. It is not
DEMONSTRATED until it is replicated on 2026+ code (the exam).

## 7. Nulls and failure

- **Null for P1.** Sweeping with four lenses covers no more known locations than one plain top-5 scout (discordant locations split
  evenly).
- **Null for P2.** Four lens sweeps cover no more than four unlensed sweeps.
- **Failure (verdict).**
  - P1 not rejected under Holm;
  - or c ≤ b;
  - or the noise median is above 30.
- **LENS-EFFECT not confirmed.** P2 not rejected under Holm, or c ≤ b. Reported as such; the lenses then add nothing over
  repetition.

  Also reported as a failure of the design's premise: per-lens unique coverage near 0 for every lens, meaning the lenses did not
  split the work.
- **Not a failure of the primary, but recorded.**
  - A RANK hit@5 no better than CTRL's means the list's extra coverage is not yet usable.
  - Checker tags that separate nothing (Fisher p ≥ 0.05) mean the checkers do not earn their place.

## 8. Procedure, stop rule and token cap

1. **Freeze.**
   - Settle §11.
   - Run §9's pending checks; replace a failing project by the next reserve, and record it.
   - Rebuild the projects and the sweep bundles: `build_bundles2.py sweep … 150000` must give the same `bundles-sweep.json`
     as the draft's, or the difference is recorded.
   - Write `prereg.json` with the sha256 of every file listed in its `files_sha256`.

   Commit and push. Nothing below happens before the push.
2. **Checkers first** (no tokens). For each project:
   - `engines-universe.mts <project> <scope> <contest> <repo> <out>`;
   - then `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz npx tsx scripts/scout/scout2-checkers.mts
     <out>/universe.json <out>/closures <project> checkers/<contest>-checkers.json`.

   Commit the checker outputs before any agent runs.
3. **Sweeps and control.** Dispatch in `bundles-sweep.json` `dispatch_order`, with the 9 attempts of a project together (4 lens,
   4 PLAIN, CTRL). Each
   final message is saved verbatim as `answers/<contest>-<ARM>.md`. There are no retries, except an infrastructure failure with
   no answer; that retry is logged.
4. **Rank.** When a project's four sweeps are in, run `build_bundles2.py rank …` and dispatch `<contest>-RANK`, saving
   `answers/<contest>-RANK.md`.
5. **Token cap: 150k per agent**, stated in the task file. An answer that arrives is graded as given, tokens are recorded, and
   attempts over 200k are flagged.
6. **Stop rule.** Stop dispatching new projects when the total reaches **22M tokens**. Projects already dispatched finish.
   Incomplete projects are left out of the tests and listed.
7. **Grade.**

   ```
   python3 -I scripts/scout/grade2.py eval/brief/SCOUT-2/sample.json eval/brief/SCOUT-2/answers eval/brief/SCOUT-2/checkers eval/brief/SCOUT-2/raw/usage.tsv eval/brief/SCOUT-2/result.json
   ```

   Results are written only on TSK's word.

## 9. Pending checks (for the main session; not run by the builder)

**(a) `dev-pool-used` name check: DONE.** TSK approved it once, and the main session ran it on the 17 contest names (12 sample +
5 reserves) and their short names against the files under `eval/dev-pool/`, printing per-name counts only.

Result (counts only):
- every full contest name: 0;
- short names: `cap` 2 (sample: 2025-07-cap), `panoptic` 6 (reserve: 2023-11-panoptic), every other 0.

`cap` is a common word. It stays in the sample for now, and the main session settles it with TSK before the freeze. The command
that was used:

```
python3 -I - <<'PY'
import os, re
names = ["2023-01-numoen","2023-04-ens","2023-06-lybra","2023-10-party","2023-10-real-wagmi","2023-12-ubiquity","2024-02-thruster",
         "2024-03-amphor","2024-03-pooltogether","2024-04-teller-finance","2024-11-oku","2025-07-cap","2023-09-asymmetry",
         "2023-11-panoptic","2024-01-napier","2024-02-althea-liquid-infrastructure","2024-03-dittoeth"]
texts = [open(os.path.join(d, f), errors="replace").read().lower() for d, _, fs in os.walk("eval/dev-pool") for f in fs]
for n in names:
    short = n[8:]
    full = sum(t.count(n.lower()) for t in texts)
    sh = sum(len(re.findall(r"(?<![a-z0-9])" + re.escape(short) + r"(?![a-z0-9])", t)) for t in texts)
    print(f"{n}\tfull={full}\tshort={sh}")
PY
```

**(b) Project check of record: `scripts/scout/scout2-precheck.mts`** (TSK: do not run `project-check.ts`).
- It is `project-check.ts` with the same sources and pins, without `eval/blind-exclusions.json`.
- It reads `library/records/entries.json` at its pinned commit `835f693`. The working-tree file changed in `f47bbd5`
  (decision 30), so `project-check.ts` stops on this checkout.
- The pinned version is a superset of today's file, so the check is stricter.
- It refused none of the 34 contest and report repositories of the sample and reserves.
- `project-check.ts` is not run for SCOUT-2.

**(c) Reserves.** A project refused by a later decision on (a) is replaced by the next reserve in order. Its graded locations change the
§2 totals, which are recomputed before the freeze.

## 10. Cost estimate

**Reference: SCOUT-1.** 3.67M tokens over 33 attempts, about 111k each. The range ran from 87k (vtvl, 557 lines) to 155k
(velodrome, 4,543 lines), roughly 85k plus 14k per 1,000 lines. SCOUT-2's sample averages 2,571 lines per project (SCOUT-1:
2,107).

| attempt | expected tokens | reasoning |
|---|---|---|
| CTRL | ~120k | the S1 prompt on a slightly larger project |
| each lens sweep | ~140k (120–160k) | every function must be read, and the output list adds 3–10k |
| each PLAIN sweep | ~140k (120–160k) | same format, limits and reading as a lens sweep |
| RANK | ~135k (110–160k) | the union (about 60–150 entries, 10–25k tokens) plus reading the places it judges |
| **per project** | **~1.38M** (1.2–1.6M) | 4 lens + 4 PLAIN + rank + control (PLAIN adds about 4 × 140k) |
| **total, 12 projects** | **~16.5M** (14–20M) | about 4.5× SCOUT-1 |

**Ceilings.** The 150k cap per agent and the **22M stop rule** (13M rescaled for PLAIN) bound the run. Checkers use no model
tokens: on the dry run, about 1 minute of CPU per small project.

## 11. Choices settled by TSK (after the draft, before the freeze)

1. **Control.** CTRL stays SCOUT-1's S1 (top 5).
2. **Compute confound.** Settled by adding PLAIN, four independent unlensed sweeps, and P2 with Holm (§5). The verdict rests on
   P1 plus the noise guard; P2 reports LENS-EFFECT.
3. **Dependencies.** TSK approved fetching the public npm tarballs the sample needs into the cache that `project_deps.py` reads.
   - They were fetched with `scripts/re-corpus/fetch_closure.py`, unchanged; then the projects and bundles were rebuilt.
   - Still unresolved, for reasons other than npm availability:
     - ens 5/18: one `@ensdomains` version returns 404 from the registry;
     - thruster 10/11 and pooltogether 4/6: imports inside nested sub-projects and submodules that the resolver does not map;
     - cap 33/50: OpenZeppelin comes through `lib/` submodules of the Sherlock copy that the resolver does not reach.
   - Agents read all in-scope code there, and Slither will abstain on those files; this is recorded.
4. **Size.** 12 projects.
5. **Project check.** The stricter pinned pre-check is the check of record (§9b).
6. **Still open.** The `cap` short-name count (§9a); the noise ceiling and kill cue words stay as drafted unless TSK changes them
   before the freeze.

## 12. Limits (stated before results)

- **Contamination.** The contests are public, dated 2023–2025, and some are inside the model's training window. Recall favours
  every AI arm equally, CTRL included, but a long list may profit more from vague recall than a top 5 does.
- **Weak labels.** Only documented High/Medium findings count. A real unreported bug counts as noise, so noise is an upper
  bound.
- **Locations are not independent.** 41% of locations come from two projects; the sign test is the check.
- **Location rule.** Sherlock and Code4rena reports link lines differently. 51 findings had no location in their text and are
  excluded, but still count as known for noise.
- **RULES-1 reach.** On the dry run, 3 of 4 rule runs ended in `error`. One cause seen: an exact pragma that is not among the
  image's pinned solc versions. Most kill/confirm signals will come from Slither, which cannot kill.
