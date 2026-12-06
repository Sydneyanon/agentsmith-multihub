# SCOUT-1 arm E: today's engines' top 5 for a whole project

Arm E is what the engines already produce, ranked the way FEEDER-1 and HUNTER-2 ranked engine tips. It uses no model tokens.
No new ranking was written. The only additions are the ones needed to go from one file to a whole project: pooling files, and
collapsing tips at the same place.

## Steps (per sample project)

1. `npx tsx scripts/scout/engines-universe.mts <project dir> <scope file> <contest> <repo root> <out>`
   - One Phase B unit per in-scope file.
   - Each unit's closure comes from foundry/2's `resolveClosure`.
   - Units come from the scope list, never from findings.
   - A file whose closure does not resolve is listed in `unresolved`. That file gets no engine output.
2. `npx tsx scripts/scout/phase-b-collect.mts <out>/universe.json <out>/closures <out>/engines-raw.json`
   - This is the Phase B collector, byte for byte (`scripts/phase-b/collect.mts` at `d7322c9`, sha256
     `6da90dfc7100f91453a922eadf5a7bb6d588c2bda4e4ffc55c1699840ebe7c1f`).
   - It runs Structural, Challenge, Slither, Weirdness, APEX and Foundry per unit.
   - Set `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz`. Tools run through the runners, offline.
3. `python3 -I scripts/scout/engines_top5.py <out>/universe.json <out>/engines-raw.json <answers>/<contest>-E.json`
   - **Per file:** HUNTER-2's `hints.py` `collect()`, unchanged. Structural first, then Weirdness questions, then Slither
     detections ordered by impact. Slither's STYLE checks are dropped, and identical (engine, rule, function, lines) tips are kept
     once.
   - **Across files:** all files' tips go into one list, sorted by (engine tier, impact, file, first line, last line, function,
     rule).
   - **Places:** tips at the same (file, function) collapse into the first one. A tip with no function is its own (file, lines)
     place.
   - **Answer:** the first 5 places, in the scouts' answer format. If the engines produce fewer than 5 places, E has fewer than 5
     suspects.

## Practice run (2022-02-foundation, tool-fit project, not in the sample)

- **Engine coverage.** All 17 in-scope files resolved. Structural and Weirdness ran on all 17. Slither ran on 10 and abstained on
  7, reported as `compile_failed` by the collector's own Slither stage, which is unchanged.
- **Tips.** 39 tips were ranked across the project.
- **Top 5.** All five suspects come from one Structural `reentrancy` result at `FETH.sol` L473. It is reported once for each of
  five FETH functions (`marketLockupFor`, `marketWithdrawFrom`, `transfer`, `transferFrom`, `withdrawAvailableBalance`), so
  under the (file, function) place rule these count as five places.
- **Result.** Graded by the SCOUT-1 rule, E hits 0 of the 8 practice locations.

This shows E's known weakness at project scale. Structural findings rank first and can fill the whole top 5 from a single
pattern. This is the ranking that exists today, so it is kept as it is. Changing it after seeing this run would tune the
baseline.
