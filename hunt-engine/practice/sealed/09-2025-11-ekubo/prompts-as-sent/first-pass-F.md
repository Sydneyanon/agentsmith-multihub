# Run-specific instructions for reviewer F (practice hunt, Code4rena 2025-11 Ekubo; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643/prompts/01b-rendered.md (read it fully and follow it). Your letter is F; write everything into $RUN/ai-tasks/review/F/. Ids: claims F-01.., seen items F-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/F/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/F/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one sentence: what you checked>", "by": "F", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/F/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/F/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/F/test/ and save -vv output to $RUN/ai-tasks/review/F/replay.log. The build uses via_ir, so compiles are slow: batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer F, lens B; 1987 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
- S17: src/base/FlashAccountant.sol lines 1-395 (234 code lines, subsystem src/base)
- S18: src/base/PayableMulticallable.sol lines 1-31 (13 code lines, subsystem src/base)
- S19: src/base/UsesCore.sol lines 1-29 (13 code lines, subsystem src/base)
- S20: src/extensions/MEVCapture.sol lines 1-262 (203 code lines, subsystem src/extensions)
- S21: src/extensions/Oracle.sol lines 1-422 (307 code lines, subsystem src/extensions)
- S22: src/extensions/TWAMM.sol lines 1-667 (480 code lines, subsystem src/extensions)
- S23: src/interfaces/IBaseNonfungibleToken.sol lines 1-30 (8 code lines, subsystem src/interfaces)
- S24: src/interfaces/ICore.sol lines 1-274 (95 code lines, subsystem src/interfaces)
- S25: src/interfaces/IExposedStorage.sol lines 1-21 (5 code lines, subsystem src/interfaces)
- S26: src/interfaces/IFlashAccountant.sol lines 1-82 (22 code lines, subsystem src/interfaces)
- S27: src/interfaces/IIncentives.sol lines 1-51 (15 code lines, subsystem src/interfaces)
- S28: src/interfaces/IOrders.sol lines 1-88 (31 code lines, subsystem src/interfaces)
- S29: src/interfaces/IPositions.sol lines 1-186 (68 code lines, subsystem src/interfaces)
- S30: src/interfaces/IRevenueBuybacks.sol lines 1-75 (18 code lines, subsystem src/interfaces)
- S31: src/interfaces/extensions/IMEVCapture.sol lines 1-31 (11 code lines, subsystem src/interfaces/extensions)
- S32: src/interfaces/extensions/IOracle.sol lines 1-84 (30 code lines, subsystem src/interfaces/extensions)
- S33: src/interfaces/extensions/ITWAMM.sol lines 1-60 (20 code lines, subsystem src/interfaces/extensions)
- S34: src/lens/CoreDataFetcher.sol lines 1-56 (45 code lines, subsystem src/lens)
- S35: src/lens/ERC7726.sol lines 1-156 (75 code lines, subsystem src/lens)
- S36: src/lens/IncentivesDataFetcher.sol lines 1-190 (105 code lines, subsystem src/lens)
- S37: src/lens/PriceFetcher.sol lines 1-293 (189 code lines, subsystem src/lens)
