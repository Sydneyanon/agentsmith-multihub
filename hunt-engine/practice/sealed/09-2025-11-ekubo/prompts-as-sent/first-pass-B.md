# Run-specific instructions for reviewer B (practice hunt, Code4rena 2025-11 Ekubo; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643/prompts/01b-rendered.md (read it fully and follow it). Your letter is B; write everything into $RUN/ai-tasks/review/B/. Ids: claims B-01.., seen items B-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/B/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/B/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one sentence: what you checked>", "by": "B", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/B/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/B/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/B/test/ and save -vv output to $RUN/ai-tasks/review/B/replay.log. The build uses via_ir, so compiles are slow: batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer B, lens A; 861 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
These areas are math or library code: for every function, try the extreme inputs (zero, one, max, min, boundary ticks/indices, values that do not fit a packed field) and the rounding direction.
- S68: src/types/counts.sol lines 1-41 (31 code lines, subsystem math)
- S69: src/types/dropKey.sol lines 1-27 (12 code lines, subsystem math)
- S70: src/types/dropState.sol lines 1-56 (28 code lines, subsystem math)
- S71: src/types/feesPerLiquidity.sol lines 1-29 (21 code lines, subsystem math)
- S72: src/types/locker.sol lines 1-26 (19 code lines, subsystem math)
- S73: src/types/mevCapturePoolState.sol lines 1-26 (18 code lines, subsystem math)
- S74: src/types/observation.sol lines 1-26 (18 code lines, subsystem math)
- S75: src/types/orderConfig.sol lines 1-63 (34 code lines, subsystem math)
- S76: src/types/orderId.sol lines 1-7 (2 code lines, subsystem math)
- S77: src/types/orderKey.sol lines 1-62 (34 code lines, subsystem math)
- S78: src/types/orderState.sol lines 1-43 (33 code lines, subsystem math)
- S79: src/types/poolBalanceUpdate.sol lines 1-26 (18 code lines, subsystem math)
- S80: src/types/poolConfig.sol lines 1-226 (120 code lines, subsystem math)
- S81: src/types/poolId.sol lines 1-7 (2 code lines, subsystem math)
- S82: src/types/poolKey.sol lines 1-40 (19 code lines, subsystem math)
- S83: src/types/poolState.sol lines 1-48 (36 code lines, subsystem math)
- S84: src/types/position.sol lines 1-53 (27 code lines, subsystem math)
- S85: src/types/positionId.sol lines 1-59 (40 code lines, subsystem math)
- S86: src/types/snapshot.sol lines 1-41 (32 code lines, subsystem math)
- S87: src/types/sqrtRatio.sol lines 1-151 (104 code lines, subsystem math)
- S88: src/types/storageSlot.sol lines 1-47 (36 code lines, subsystem math)
- S89: src/types/swapParameters.sol lines 1-83 (67 code lines, subsystem math)
- S90: src/types/tickInfo.sol lines 1-33 (24 code lines, subsystem math)
- S91: src/types/timeInfo.sol lines 1-54 (39 code lines, subsystem math)
- S92: src/types/twammPoolState.sol lines 1-58 (47 code lines, subsystem math)
