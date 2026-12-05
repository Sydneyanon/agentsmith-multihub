# The 31 Q-017 development pairs through the five engines (graded on dev)

Inputs:
- `entries.json`: 31 runner entries, source `real-pair`. The store is `~/.cache/agentsmith-pairs`, and the hashes match `eval/brief/Q-017/dev-pairs.json`.
- `labels.json`: the labelled function of each pair.
  - The pairs give a function and a line range, not exact lines.
  - So location is function-level only, and `hit_line_strict` is 0 by construction and claims nothing.
- The held-out pairs are not here and were not read.

Commands:

    npx tsx scripts/calibration/run.ts --entries eval/brief/P1-dev-pairs/entries.json --store ~/.cache/agentsmith-pairs --out <run-n> --cache <empty dir n>   (n = 1, 2)
    npx tsx scripts/loop/calibration-matrix.ts eval/brief/P1-dev-pairs/cells.json eval/brief/P1-dev-pairs/entries.json eval/brief/P1-dev-pairs/matrix.json --labels eval/brief/P1-dev-pairs/labels.json
    npx tsx scripts/calibration/false-alarms.ts eval/brief/P1-dev-pairs/cells.json eval/brief/P1-dev-pairs/entries.json --out eval/brief/P1-dev-pairs/rates.json

Determinism: two runs, each from its own empty cache (0 hits, 310 misses each), produced byte-identical `cells.json` (sha256 7abf382c…, see `cells-sha256.txt`).

## Results

| | n | Result |
|---|---|---|
| Structural ∪ Slither: labelled class at the labelled function | 31 | **4** (all strict class) |
| Same, file level (secondary) | 31 | 6 |
| Status: detected / flagged only (Weirdness) / missed | 31 | 6 / 6 / 19 |

False alarms on the real fixed versions (claimed class for Structural and Slither, any flag for Weirdness and APEX):

| Engine | Flagged / analysed | Among the pairs it detected |
|---|---|---|
| Structural | 4/31 = 12.9% | 4/6: it noticed the fix in only 2 of the 6 pairs it detected |
| Slither | 0/1 | 0/0 |
| Weirdness | 9/31 = 29.0% (any flag) | 9/9 |
| APEX | 0/7 (any flag) | 0/0 |
| Foundry | 0/0 | not applicable (no lead that a frozen template covers) |

## What did not run, and why
- **Slither analysed 2 of 31.** The other 29 are `compile_failed`. Each pair is the single file from its project, and its imports are not resolvable on their own. This is a toolchain limit (Phase 2, Q-018). Nothing in the pairs was changed to make them compile.
- **APEX ran on 7.** 16 were `abstained_at_deployment` and 8 had `no_deployable_contract` (libraries or abstract contracts).
- **Foundry** has no frozen template for 20 of the pairs' leads. Another 6 are `old_solidity_not_compiled`.
- **Classes no engine claims:** signature (5) and denial-of-service (2) have no engine class. Their misses are "no capability" by definition.

Status: graded on dev. Not "improved". These numbers feed the Phase 1 scoreboard (`scripts/calibration/scoreboard.ts`).
