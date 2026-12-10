# Run-specific instructions for reviewer B (practice hunt, Code4rena 2025-11 Sequence (Trails); nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-11-sequence-20261210-101013
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-11-sequence-20261210-101013/prompts/01b-rendered.md (read it fully and follow it). Your letter is B; write everything into $RUN/ai-tasks/review/B/. Ids: claims B-01.., seen items B-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/B/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/B/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one full sentence, 30+ characters: what you checked>", "by": "B", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report, and the sponsor docs in known-sources/docs (flow docs; the in-scope contracts are meant to run as delegatecall extensions of Sequence v3 wallets: model threats with that in mind)). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/B/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/B/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/B/test/ and save -vv output to $RUN/ai-tasks/review/B/replay.log. Batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer B, lens A; 614 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
- S01: src/TrailsIntentEntrypoint.sol lines 1-214 (141 code lines, subsystem src)
- S02: src/TrailsRouter.sol lines 1-407 (288 code lines, subsystem src)
- S03: src/TrailsRouterShim.sol lines 1-82 (40 code lines, subsystem src)
- S04: src/guards/DelegatecallGuard.sol lines 1-39 (12 code lines, subsystem src/guards)
- S05: src/interfaces/IMulticall3.sol lines 1-38 (20 code lines, subsystem src/interfaces)
- S06: src/interfaces/ITrailsIntentEntrypoint.sol lines 1-112 (40 code lines, subsystem src/interfaces)
- S07: src/interfaces/ITrailsRouter.sol lines 1-141 (61 code lines, subsystem src/interfaces)
- S08: src/interfaces/ITrailsRouterShim.sol lines 1-23 (12 code lines, subsystem src/interfaces)
