# Run-specific instructions for reviewer A (practice hunt, Code4rena 2025-11 Ekubo; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643/prompts/01b-rendered.md (read it fully and follow it). Your letter is A; write everything into $RUN/ai-tasks/review/A/. Ids: claims A-01.., seen items A-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/A/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/A/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one sentence: what you checked>", "by": "A", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/A/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/A/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/A/test/ and save -vv output to $RUN/ai-tasks/review/A/replay.log. The build uses via_ir, so compiles are slow: batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer A, lens A; 1978 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
These areas are math or library code: for every function, try the extreme inputs (zero, one, max, min, boundary ticks/indices, values that do not fit a packed field) and the rounding direction.
- S41: src/libraries/CoreLib.sol lines 1-150 (81 code lines, subsystem math)
- S42: src/libraries/CoreStorageLayout.sol lines 1-137 (77 code lines, subsystem math)
- S43: src/libraries/ExposedStorageLib.sol lines 1-95 (73 code lines, subsystem math)
- S44: src/libraries/ExtensionCallPointsLib.sol lines 1-274 (238 code lines, subsystem math)
- S45: src/libraries/FlashAccountantLib.sol lines 1-285 (169 code lines, subsystem math)
- S46: src/libraries/IncentivesLib.sol lines 1-110 (55 code lines, subsystem math)
- S47: src/libraries/OracleLib.sol lines 1-56 (34 code lines, subsystem math)
- S48: src/libraries/RevenueBuybacksLib.sol lines 1-38 (20 code lines, subsystem math)
- S49: src/libraries/TWAMMLib.sol lines 1-146 (106 code lines, subsystem math)
- S50: src/libraries/TWAMMStorageLayout.sol lines 1-95 (48 code lines, subsystem math)
- S51: src/libraries/TimeDescriptor.sol lines 1-45 (35 code lines, subsystem math)
- S52: src/math/constants.sol lines 1-27 (6 code lines, subsystem math)
- S53: src/math/delta.sol lines 1-119 (100 code lines, subsystem math)
- S54: src/math/exp2.sol lines 1-207 (200 code lines, subsystem math)
- S55: src/math/fee.sol lines 1-26 (18 code lines, subsystem math)
- S56: src/math/isPriceIncreasing.sol lines 1-11 (6 code lines, subsystem math)
- S57: src/math/liquidity.sol lines 1-138 (87 code lines, subsystem math)
- S58: src/math/sqrtRatio.sol lines 1-102 (75 code lines, subsystem math)
- S59: src/math/tickBitmap.sol lines 1-119 (79 code lines, subsystem math)
- S60: src/math/ticks.sol lines 1-165 (97 code lines, subsystem math)
- S61: src/math/time.sol lines 1-66 (41 code lines, subsystem math)
- S62: src/math/timeBitmap.sol lines 1-84 (58 code lines, subsystem math)
- S63: src/math/twamm.sol lines 1-143 (90 code lines, subsystem math)
- S64: src/types/bitmap.sol lines 1-74 (27 code lines, subsystem math)
- S65: src/types/buybacksState.sol lines 1-99 (86 code lines, subsystem math)
- S66: src/types/callPoints.sol lines 1-71 (60 code lines, subsystem math)
- S67: src/types/claimKey.sol lines 1-25 (12 code lines, subsystem math)
