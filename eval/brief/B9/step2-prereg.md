# B9 step 2 pre-registration: uninitialized-storage relabel and class map (DRAFT, awaiting Grok review)

**Status: DRAFT, awaiting Grok review. Not passed.** Written 2026-12-05, before any step-2 number is computed. The script
`scripts/calibration/b9-step2.ts` exists and is unit-tested on hand-made cells only. It has not been run on stored cells.
Development data only.

> **Step 2 is sealed-ungradeable. Status: development only, sealed-ungradeable, not shipped.**
> Uninitialized storage pointers do not compile from solc 0.5.0 on, so a sealed set of modern code cannot hold a firing.
> Even a perfect score needs at least 6 marked files, all of the class, before the two-sided 95% Clopper-Pearson lower bound
> on class precision clears 50%: 3/3 gives 0.292, 5/5 gives 0.478, 6/6 gives 0.541 (the lower bound for n/n is
> 0.025^(1/n)). No modern sealed set can reach 6. So no graded run can show the 50% bound, and step 2 cannot be adopted:
> `classes.ts` and `capabilities.ts` do not change because of it. At most, one development re-score may later be run as a
> plumbing check, on Grok's word, after this file is pinned. It is not run now and its result is not evidence.

**Run guard.** The main path refuses to run until `eval/brief/B9/step2-prereg.json` exists and every pin in it matches the file
on disk. It is written when Grok passes this draft, with this schema:
- `files`: the sha256 of `eval/brief/B9/step2-prereg.md` (this file), `scripts/calibration/b9-step2.ts`,
  `scripts/calibration/n30.ts` (it supplies `measure`, `hit` and `INCUMBENT`) and `apps/api/src/library/classes.ts` (the
  incumbent's class counting).
- `inputs`: the sha256 of every input the run reads: `library_cells`, `mutation_cells`, `mutation_entries`, `real_cells`,
  `real_entries`, `library_entries`, `n11_labels` and `real_misses` (`eval/brief/P2-misses/misses.json`).
- Each pin must be a 64-hex sha256 of an existing file, and must match it. A missing, malformed or drifted pin refuses the run
  and names the pin (`pinProblems`, unit-tested, including a drifted script pin).

## What is already known (seen, so it is not evidence)
- N-30 `result.md`: Slither's `uninitialized-storage` fires on 3 library vulnerable files, and all 3 have class `other`. The
  incumbent maps the detector to engine class `uninitialized-state` (`capabilities.ts`). No library class counts that engine
  class, so these firings score as nothing.
- `library/records/entries.json` has exactly 3 SmartBugs-curated entries with class `other`. So the 3 firings fall on what is
  very likely every `other` entry. If the relabel below moves all 3, the development recall and precision are close to
  foregone (3/3). They show the plumbing works. They are not evidence that the map is good.
- Slither semantics: `uninitialized-storage` reports a local variable of storage type that is declared without being assigned.
  Such a variable points at slot 0 and up, so writes through it overwrite state (SWC-109). Since Solidity 0.5.0 this is a compile
  error. The detector can only fire on code built with solc < 0.5, so its live reach is limited to legacy contracts.

## Hypothesis
Slither's `uninitialized-storage` detector finds the uninitialized-storage-pointer bug that SmartBugs files under the catch-all
`other`. Giving that bug its own library class, through a relabel taken from the dataset's own label text (never from engine
output), and counting the detector for that class, turns these firings into correct detections. It does not create a class
whose leads are mostly wrong.

## Candidate `b9-uninit-storage/1`

### Relabel: new class rule version `library-classes/b9-step2-candidate`
- New library class: `uninitialized-storage` (uninitialized storage pointer, SWC-109).
- The rule applies only to entries whose current class is `other` or `unclassified`, because these are the entries with no
  fitting class today. No entry with a specific class is re-labelled.
  - **SmartBugs-curated, class `other`.** The entry becomes `uninitialized-storage` when its vulnerable code (read from the
    library store, with sha256 checked against `parts.vulnerable_code.sha256`; a read whose entry has no sha256 there is
    refused and stops the run) has a SmartBugs annotation comment
    `<report> OTHER - <text>` whose text matches `/uninitiali[sz]ed\s+storage|storage\s+pointer/i`.
  - **DeFiHackLabs, class `unclassified`.** The entry becomes `uninitialized-storage` when its title matches the same pattern.
    A title that the incumbent rules already send elsewhere (for example `/initiali[sz]/` to `initializer`) is not touched. This
    is a known limit.
  - **Mutation entries** inherit the relabel of their `mutation.from_entry`.
  - **Real development pairs** keep the pair manifest's label (`canonicalClass`). They have no `other` label to relabel.
- The relabel function reads entries and source text only. It never reads cells or findings, and a unit test checks this.
- If no entry is relabelled, the step is **VOID**: there is no label to score against. It is reported as VOID, not as FAIL.

### Map
- Detector override: Slither check `uninitialized-storage` maps to engine class `uninitialized-storage`. The other two
  detectors that the incumbent folds into `uninitialized-state` (`uninitialized-state`, `uninitialized-local`) keep their
  incumbent class and count for nothing, exactly as today. Mapping the shared engine class would pull them in, and nothing has
  been preregistered about them.
- Class counting (`ENGINE_CLASSES.slither`): engine class `uninitialized-storage` counts for library class
  `uninitialized-storage` only.
- Nothing else changes. The candidate lives in the script. `apps/api/src/engine/capabilities.ts` and
  `apps/api/src/library/classes.ts` are not changed by step 2.

## Universe (stored cells; no engine runs; development data)
The same inputs as N-30, pinned by sha256 in `eval/brief/N-30/prereg.json`. The script records the sha256 of every file it reads
in its result.
- Library set: cells f1375320674e02a5fe7d86c74e9d83d574c7fe3a3c371b48bffb10c2481aa87e, entries `library/records/entries.json`,
  and the library store, for the relabel text only.
- Mutation fixed controls: cells 380bc66c6394517c8d39d889a8cedbd2a712d0cb5ea47037031d525da70c4179, with their entries file.
- Real development pairs: cells 7abf382c97e85dab13c8c8343d6eb80553f5a775ddde8451cdd65b8d6055ecd7
  (`eval/brief/P1-dev-pairs`), and the 27 real-pair misses `eval/brief/P2-misses/misses.json`
  (bda4cba7f0a4175ab0810a07e198ad94aa03817783877bf0e08c3da0d93ba51d) for metric 5.
- No sealed or held-out path is read.

## Metrics
Each metric is computed under the incumbent map and under the candidate map, on the same cells, with the candidate labels. The
incumbent counts nothing for either `other` or `uninitialized-storage`, so its numbers do not depend on the labels.

0. **Relabel count:** the entries moved, listed by id and source.
1. **Recall, `uninitialized-storage`, library set.** These are the relabelled vulnerable versions where Slither ran. A version
   counts as detected when Slither raises a class that counts for its library class (file level, `outcomeOf` semantics). Where an
   N-11 line label exists, the location is reported beside it (function, or a line within 5).
2. **False alarms on fixed controls, per set** (library, mutation, real). This is the share of fixed versions where Slither raises
   a class that counts for the entry's own class, out of all fixed versions analysed. It is metric 3 of the scoreboard, as in N-30.
3. **Spread.** Where `uninitialized-storage` fires, by candidate library class and version, in each set.
4. **Class-precision bound** (`eval/loop/README.md`). This is the share with candidate class `uninitialized-storage` among all
   library vulnerable files where the `uninitialized-storage` detector fires (Slither ran). The marked count, the share and the
   breakdown by class are all reported.
5. **Real pairs.** Whether `uninitialized-storage` fires on any development pair (listed by pair and version), and the
   **count of the 27 real-pair misses whose outcome changes** (`missesMoved`). For each miss, Slither's outcome on the vulnerable
   version is taken under each map: `function` (a finding whose class counts for the pair's class, in the labelled function),
   `file` (such a finding elsewhere in the file), `none`, or `not-ran` (no Slither cell that ran). A miss moves when its outcome
   under the candidate differs from its outcome under the incumbent. Only the Slither map changes, so only Slither's outcome is
   compared. The count, the number of misses where Slither ran, and each moved miss with both outcomes are reported. No real pair
   has label `uninitialized-storage`, so 0 is expected; a non-zero count would be a plumbing error to report, not a gain.

## Nulls
Both are computed on the same cells and labels as the candidate.
- **Incumbent null.** The incumbent map (`INCUMBENT` in `n30.ts`, the active `capabilities.ts` and `classes.ts` counting). It
  counts nothing for `other` or `uninitialized-storage`, so its recall for the new class is 0 by construction. The candidate's
  recall must be strictly above it (pass rule (a)).
- **Prevalence null.** The base rate of the new class: the share of library vulnerable files with candidate class
  `uninitialized-storage` among all library vulnerable files where Slither ran (`prevalence`). This is the class precision of a
  rule that marks every Slither-ran vulnerable file. The candidate's class precision (metric 4) must be strictly above it (pass
  rule (d)). Numerator, denominator and share are reported.

## Cost model
Re-scoring stored cells, no engine runs. The script reads the pinned cells, entries, N-11 labels and miss list, and the library
store for the relabel text. It runs no Slither, compiler or other engine, makes no network call and writes only
`step2-result.json`. The change it scores is a relabel and a class map: once mapped, it adds no analysis time and no engine cost.
Its cost is in reviewer attention: every lead the new class raises is read by someone, which is why class precision (metric 4)
and false alarms (metric 2) are the gates.

## Pass rule (development only; it adopts nothing, because step 2 is sealed-ungradeable)
- **VOID** if metric 0 is 0.
- **PASS (development)** when (a), (b) and (d) hold:
  - (a) candidate recall (metric 1) is strictly above the incumbent null's (which is 0 by construction);
  - (b) class precision (metric 4) is at least 50%;
  - (d) class precision (metric 4) is strictly above the prevalence null.
- **FAIL** when any of (a), (b) or (d) does not hold. A failure is kept and reported.
- (c) is a flag, not a pass criterion, as in step 1(a) criterion 4. If any fixed-set false-alarm rate (metric 2) rises by more
  than 10 percentage points over the incumbent, the result is marked "noisy". A noisy result does not fail, and it is not
  dropped, as in N-30. It is not adopted, nor taken further, without Grok's explicit call (`verdict.adoptable_without_call` is
  false).
- **Limits stated now.** SmartBugs `other` entries have no fixed version, and the mutation generator makes no `other` controls
  that we know of. So metric 2 may be unable to see this change ("not measurable", not "clean"), as in N-30 limit 1. With about 3
  marked files, a precision of 3/3 has a 95% Clopper-Pearson lower bound of 29.2%. The development number cannot show the
  bound holds.

## Held-out grading: none (sealed-ungradeable)
A development PASS adopts nothing. Adoption would mean a new `classes.ts` rule version plus a `capabilities.ts` change, made as
new versions and never as silent edits, after one graded run on a sealed set. Step 2 cannot have that run (see the status block):
a sealed set of modern code holds no firing, and even a legacy set would need at least 6 marked files, all of the class, for the
Clopper-Pearson lower bound to clear 50%. So step 2 is declared sealed-ungradeable now, before any number is seen. It stays
development only and is not shipped, whatever the development result. Only a new preregistration, citing a sealed legacy set
that Grok judges can reach 6 marked files, could reopen grading.

## Not in scope
No change to the active capability map or the library class rules, no promotion, no held-out data, no engine run. The
`uninitialized-state` and `uninitialized-local` detectors are not mapped. Step 1(a) is parked (`step1a-rule.md`).
