# B9 step 2 pre-registration: uninitialized-storage relabel and class map (DRAFT, awaiting Grok review)

**Status: DRAFT, awaiting Grok review. Not passed.** Written 2026-12-05, before any step-2 number is computed. The script
`scripts/calibration/b9-step2.ts` exists and is unit-tested on hand-made cells only. It has not been run on stored cells. Its
main path refuses to run until `eval/brief/B9/step2-prereg.json` exists and holds this file's sha256. That file is written when
Grok passes this draft. Development data only. Held-out grading is Grok's.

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
    library store, with sha256 checked against `parts.vulnerable_code.sha256`) has a SmartBugs annotation comment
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
  (`eval/brief/P1-dev-pairs`).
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
5. **Real pairs.** Whether `uninitialized-storage` fires on any development pair, and whether any of the 27 misses moves.

## Pass rule (development; it decides only whether step 2 goes to Grok for sealed grading)
- **VOID** if metric 0 is 0.
- **PASS (development)** when all three hold:
  - (a) candidate recall (metric 1) is strictly above the incumbent's (which is 0 by construction);
  - (b) class precision (metric 4) is at least 50%;
  - (c) no fixed-set false-alarm rate (metric 2) rises by more than 10 percentage points over the incumbent. If one does, the
    result is marked "noisy". It is not dropped, as in N-30.
- **FAIL** otherwise. A failure is kept and reported.
- **Limits stated now.** SmartBugs `other` entries have no fixed version, and the mutation generator makes no `other` controls
  that we know of. So metric 2 may be unable to see this change ("not measurable", not "clean"), as in N-30 limit 1. With about 3
  marked files, a precision of 3/3 has a 95% Clopper-Pearson lower bound of 29.2%. The development number cannot show the
  bound holds.

## Held-out grading (Grok's)
A development PASS adopts nothing. Adoption means a new `classes.ts` rule version plus a `capabilities.ts` change, made as new
versions and never as silent edits. It needs one graded run on a sealed set that Grok chooses, with the same relabel, map, metrics
and pass rule. That run happens only after Grok passes this preregistration, and it adds a minimum-data rule: at least 3 vulnerable
files relabelled `uninitialized-storage` and at least 4 files marked by the detector, or the verdict is INSUFFICIENT. Sealed sets
of modern (solc ≥ 0.5) code cannot contain a firing (see above), so Grok may judge that no sealed set can grade this step. If so,
step 2 stops at development and is not shipped.

## Not in scope
No change to the active capability map or the library class rules, no promotion, no held-out data, no engine run. The
`uninitialized-state` and `uninitialized-local` detectors are not mapped. Step 1(a) is parked (`step1a-rule.md`).
