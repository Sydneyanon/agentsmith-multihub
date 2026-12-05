# N-30 pre-registration: Slither class-map candidate (classification fix, not a new detector)

Written 2026-12-05T03:56Z, before any N-30 number is computed. Committed and pushed before grading. Development data only.

## Hypothesis
Slither's `timestamp` detector already fires on SmartBugs time-manipulation code. Today it maps to no class (informational), so the
scoreboard counts it as nothing. Mapping it to `time-manipulation`, and counting that class for library class `time-manipulation`,
raises time-manipulation recall without running any engine again.

## Candidate `n30-class-map/1`
- Detector map: `timestamp` -> `time-manipulation` (added).
- Class counting (`ENGINE_CLASSES.slither`): `time-manipulation` counts for library class `time-manipulation` (added).
- `uninitialized-storage` already maps to `uninitialized-state` (capabilities.ts), but no library class counts that class, and no
  library class fits it. Its firings are reported. It is not scored for recall, because there is no label to score it against.
- The candidate lives in the measurement script. The active map in `apps/api/src/engine/capabilities.ts` is NOT changed by N-30.

## Universe (stored cells; no engine runs)
- Library set: cells sha256 f1375320674e02a5fe7d86c74e9d83d574c7fe3a3c371b48bffb10c2481aa87e (the Phase 1 scoreboard input), entries `library/records/entries.json`.
- Mutation fixed controls: cells sha256 380bc66c6394517c8d39d889a8cedbd2a712d0cb5ea47037031d525da70c4179.
- Real development pairs: cells sha256 7abf382c97e85dab13c8c8343d6eb80553f5a775ddde8451cdd65b8d6055ecd7.
- The held-out set is not read.

## Metrics (incumbent map, then candidate map, on the same cells)
1. Recall, time-manipulation, library set: vulnerable versions with time-manipulation as the library class, where Slither ran.
   Scored by `outcomeOf` (file level, class counts). Where an N-11 line label exists, the location (`hit_line`) is reported beside it.
2. False alarms on fixed controls, per set (mutation, real): fixed versions where Slither raises a class counting for the entry's own
   class, divided by fixed versions analysed. This is the scoreboard's metric 3 definition, recomputed under each map.
3. Spread: how many library and mutation files `timestamp` now marks as time-manipulation, and in which library classes.
4. Real pairs: whether any of the 27 misses moves, in particular the 4 routed to N-30.

## Pass rule (from CLAUDE-BRIEF N-30)
- PASS if time-manipulation recall on SmartBugs rises from the incumbent's value to 5/5.
- Metric 2 is compared with the incumbent rate on the same cells (Slither mutation 56/129 = 43.4% in the Phase 1 scoreboard).
  If the candidate's rate on either fixed set exceeds the incumbent's by more than 10 percentage points, the candidate is marked
  "noisy". It is not dropped.
- The result is labelled "classification fix, not a new detector". These SmartBugs files were seen before (the brief's own run),
  so this is development evidence only. Held-out grading stays with Grok.

## Not in scope
No change to the active capability map, no promotion and no held-out data. The 2 file-level misses (location, not class) are
reported, not fixed.
