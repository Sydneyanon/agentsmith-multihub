# Run-specific instructions for reviewer B (practice hunt, Code4rena 2025-10 Covenant; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/prompts/01b-rendered.md (read it fully and follow it). Your letter is B; write everything into $RUN/ai-tasks/review/B/. Ids: claims B-01.., seen items B-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/B/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/B/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one full sentence, 30+ characters: what you checked>", "by": "B", "claim_id": <id or null>}.
- Code: $RUN/workspace/src (in-scope list $RUN/stage1/scope.json). Contest README: $RUN/contest-README.md. Known-issue sources: README "Publicly known issues" plus $RUN/known-sources/ (prior audit PDF, V12 automated list, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (src, lib, remappings symlinked; test dir `test`). Put yours in $RUN/testbed/test/review/B/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/B/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/B/test/ and save -vv output to $RUN/ai-tasks/review/B/replay.log. Batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer B, lens A; 1070 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
- S01: src/Covenant.sol lines 1-562 (344 code lines, subsystem src)
- S02: src/curators/CovenantCurator.sol lines 1-200 (99 code lines, subsystem src/curators)
- S04: src/curators/oracles/BaseAdapter.sol lines 1-63 (32 code lines, subsystem src/curators/oracles)
- S05: src/curators/oracles/CrossAdapter.sol lines 1-133 (72 code lines, subsystem src/curators/oracles)
- S06: src/curators/oracles/chainlink/ChainlinkOracle.sol lines 1-59 (26 code lines, subsystem src/curators/oracles/chainlink)
- S07: src/curators/oracles/pyth/PythOracle.sol lines 1-113 (63 code lines, subsystem src/curators/oracles/pyth)
- S08: src/lex/latentswap/LatentSwapLEX.sol lines 1-564 (385 code lines, subsystem src/lex/latentswap)
- S26: src/synths/SynthToken.sol lines 1-90 (49 code lines, subsystem src/synths)

- Test command note (found by reviewer A): the plain command fails in this testbed because the symlinked src resolves outside the allowed paths. Use instead, from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; FOUNDRY_ALLOW_PATHS='["/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/workspace"]' forge test --remappings "src/=/home/user/agentsmith-multihub/hunt-engine/runs/2025-10-covenant-20261210-155007/workspace/src/" --match-path 'test/review/B/*' -vv`
