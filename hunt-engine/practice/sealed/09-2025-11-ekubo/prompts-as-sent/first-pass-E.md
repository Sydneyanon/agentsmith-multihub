# Run-specific instructions for reviewer E (practice hunt, Code4rena 2025-11 Ekubo; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-11-ekubo-20261210-051643/prompts/01b-rendered.md (read it fully and follow it). Your letter is E; write everything into $RUN/ai-tasks/review/E/. Ids: claims E-01.., seen items E-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/E/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/E/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one sentence: what you checked>", "by": "E", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/E/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/E/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/E/test/ and save -vv output to $RUN/ai-tasks/review/E/replay.log. The build uses via_ir, so compiles are slow: batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer E, lens A; 1951 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
- S01: src/Core.sol lines 1-856 (638 code lines, subsystem src)
- S02: src/Incentives.sol lines 1-119 (79 code lines, subsystem src)
- S03: src/MEVCaptureRouter.sol lines 1-45 (34 code lines, subsystem src)
- S04: src/Orders.sol lines 1-177 (130 code lines, subsystem src)
- S05: src/Positions.sol lines 1-70 (38 code lines, subsystem src)
- S06: src/PositionsOwner.sol lines 1-78 (37 code lines, subsystem src)
- S07: src/RevenueBuybacks.sol lines 1-190 (113 code lines, subsystem src)
- S08: src/Router.sol lines 1-451 (302 code lines, subsystem src)
- S09: src/TokenWrapper.sol lines 1-184 (109 code lines, subsystem src)
- S10: src/TokenWrapperFactory.sol lines 1-43 (17 code lines, subsystem src)
- S11: src/base/BaseExtension.sol lines 1-84 (48 code lines, subsystem src/base)
- S12: src/base/BaseForwardee.sol lines 1-53 (19 code lines, subsystem src/base)
- S13: src/base/BaseLocker.sol lines 1-120 (51 code lines, subsystem src/base)
- S14: src/base/BaseNonfungibleToken.sol lines 1-137 (69 code lines, subsystem src/base)
- S15: src/base/BasePositions.sol lines 1-343 (251 code lines, subsystem src/base)
- S16: src/base/ExposedStorage.sol lines 1-32 (16 code lines, subsystem src/base)
