# P2-misses: the 27 real-pair misses of Phase 1, and the Forge's view of them

Development data only. The held-out set is not read. No engine is run: these files are derived from the committed Phase 1 cells.

- `misses.json` and `misses.md`: one row per confirmed development pair the engines missed (27 of 31). Each row gives the class, the miss reason (the scoreboard's `missReason`), the pragma, the closest engine and why, and the route: `N-30` for a mapping problem, `function-attribution` when a counting finding was in the file but not the labelled function, otherwise `engine-candidate`. An item whose unmapped detectors are all Slither Informational or Optimization detectors (`slither-detectors.json`, Slither 0.11.3's own list) has nothing to map and is an engine candidate (Grok, thread 0bd36050 #6): this moved both former N-30 items, so N-30 has none. The no_capability misses are also grouped by needed capability, biggest group first.
  Regenerate with `npx tsx scripts/calibration/misses.ts --module`. The `--module` flag also rewrites `apps/api/src/brain/forge/real-misses.generated.ts`.
- `forge-view.txt` (`npx tsx scripts/forge-view-text.ts`): the Forge's sources, weaknesses and proposals as `forgeView()` returns them on this commit. W5 is the capability gaps and W6 the mapping problems. PR3 is grouped by needed capability; PR5 routes the mapping problems to N-30.

Inputs and their sha256:
- `eval/brief/P1-dev-pairs/cells.json` is 7abf382c…, the scoreboard's real set.
- `entries.json` is 3f27654d….
- `eval/brief/Q-017/dev-pairs.json` is listed in `misses.json` under `inputs`.

`sources.test.ts` checks two things:
- every `eval/brief/*/misses.json` is a registered Forge source;
- the split agrees with `P1-scoreboard/scoreboard.json` metric 2: 17, 6, 2 and 2.
