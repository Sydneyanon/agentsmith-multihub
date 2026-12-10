# Run-specific instructions for reviewer A (practice hunt, Code4rena 2025-10 Covenant; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/prompts/01b-rendered.md (read it fully and follow it). Your letter is A; write everything into $RUN/ai-tasks/review/A/. Ids: claims A-01.., seen items A-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/A/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/A/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one full sentence, 30+ characters: what you checked>", "by": "A", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/A/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/A/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/A/test/ and save -vv output to $RUN/ai-tasks/review/A/replay.log. Batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer A, lens A; 1619 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
These areas are math or library code: for every function, try the extreme inputs (zero, one, max, min, boundary ticks/indices, values that do not fit a packed field) and the rounding direction.
- S03: src/curators/lib/Errors.sol lines 1-32 (12 code lines, subsystem math)
- S09: src/lex/latentswap/libraries/DebtMath.sol lines 1-116 (55 code lines, subsystem math)
- S10: src/lex/latentswap/libraries/FixedPoint.sol lines 1-29 (17 code lines, subsystem math)
- S11: src/lex/latentswap/libraries/LSErrors.sol lines 1-26 (23 code lines, subsystem math)
- S12: src/lex/latentswap/libraries/LatentMath.sol lines 1-416 (200 code lines, subsystem math)
- S13: src/lex/latentswap/libraries/LatentSwapLogic.sol lines 1-1218 (785 code lines, subsystem math)
- S14: src/lex/latentswap/libraries/SaturatingMath.sol lines 1-69 (43 code lines, subsystem math)
- S15: src/lex/latentswap/libraries/SqrtPriceMath.sol lines 1-159 (101 code lines, subsystem math)
- S16: src/lex/latentswap/libraries/TokenData.sol lines 1-111 (65 code lines, subsystem math)
- S17: src/lex/latentswap/libraries/Uint512.sol lines 1-108 (66 code lines, subsystem math)
- S18: src/libraries/Errors.sol lines 1-22 (19 code lines, subsystem math)
- S19: src/libraries/Events.sol lines 1-148 (50 code lines, subsystem math)
- S20: src/libraries/MarketParams.sol lines 1-18 (10 code lines, subsystem math)
- S21: src/libraries/MultiCall.sol lines 1-34 (12 code lines, subsystem math)
- S22: src/libraries/NoDelegateCall.sol lines 1-17 (12 code lines, subsystem math)
- S23: src/libraries/SafeMetadata.sol lines 1-73 (47 code lines, subsystem math)
- S24: src/libraries/Utils.sol lines 1-17 (10 code lines, subsystem math)
- S25: src/libraries/ValidationLogic.sol lines 1-136 (92 code lines, subsystem math)
