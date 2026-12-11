# Run-specific instructions for reviewer B (practice hunt, Code4rena 2025-07 GTE spot CLOB and router; nothing is ever submitted)

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609
- Your base instructions: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/prompts/01b-rendered.md (read it fully and follow it). Your letter is B; write everything into $RUN/ai-tasks/review/B/. Ids: claims B-01.., seen items B-S01..
- Your areas are below (search plan). Write $RUN/ai-tasks/review/B/areas.json exactly as the brief says. Never leave an owned area "not done" for budget: there is no token cap on reading.
- Coverage ledger: $RUN/coverage/stones.json lists every externally callable in-scope function. For every function you examined (at least every one in your areas), write a mark to $RUN/ai-tasks/review/B/coverage.json: a list of {"stone": <the stone id or name exactly as in stones.json>, "verdict": "claim"|"sound"|"out", "why": "<one full sentence, 30+ characters: what you checked>", "by": "B", "claim_id": <id or null>}.
- Code: $RUN/workspace/contracts (in-scope list $RUN/stage1/scope.json; launchpad/ is out of scope). Contest README: $RUN/contest-README.md. Known-issue sources: README "Automated Findings / Publicly Known Issues" plus $RUN/known-sources/ (two prior Zellic audit PDFs in audits/, 4naly3er automated report). An automated-tool finding is not a drop: claim it with an eligibility_note.
- Also read $RUN/ai-tasks/review/similar-patterns.json, lessons.md, recent-hacks.md. (Private lessons: count 0 tonight, nothing to read.)
- Tests: use the testbed $RUN/testbed (a copy of the contracts and the contest's own test suite, lib symlinked; the contest's PoC base is test/c4-poc/PoCTestBase.t.sol). Put yours in $RUN/testbed/test/review/B/ and run from $RUN/testbed: `export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/review/B/*' -vv`. Do not touch other letters' folders. Keep master copies in $RUN/ai-tasks/review/B/test/ and save -vv output to $RUN/ai-tasks/review/B/replay.log. Batch your tests.
- Required outputs: claims.json, seen-low.json, dropped.json, deps.json, notes.md (each bullet starts with an id or `sound:`), areas.json, coverage.json, test/, replay.log.
- Every claim needs a forge test passing on unmodified code using only what an ordinary user/attacker can do (no admin keys unless the README says the role is untrusted, no vm.store on protocol state, real protocol contracts; say plainly if anything is mocked). Assert the harm in numbers where you can.
- Hard rules: NO internet. Do not search for, recall or reconstruct any judged report, findings list or discussion of this contest; if you notice you remember any, do not use it and say so in notes. Read nothing outside $RUN and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/, grade files or other reviewers' folders. Write no files outside your folders.

## Your areas (reviewer B, lens A; 1485 code lines)
You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.
Write `areas.json` in your folder: [{"area": "<id>", "status": "done" | "not-done", "why"}]. There is no token
cap on reading: an owned area is never left "Not done (budget)". An area you could not finish is re-assigned.
Read outside your areas whenever a call leads there, but your areas come first.
- S01: contracts/account-manager/AccountManager.sol lines 1-360 (211 code lines, subsystem contracts/account-manager)
- S02: contracts/account-manager/IAccountManager.sol lines 1-46 (25 code lines, subsystem contracts/account-manager)
- S03: contracts/clob/CLOB.sol lines 1-993 (634 code lines, subsystem contracts/clob)
- S04: contracts/clob/CLOBManager.sol lines 1-342 (211 code lines, subsystem contracts/clob)
- S05: contracts/clob/ICLOB.sol lines 1-149 (107 code lines, subsystem contracts/clob)
- S06: contracts/clob/ICLOBManager.sol lines 1-47 (33 code lines, subsystem contracts/clob)
- S07: contracts/clob/ILimitLens.sol lines 1-24 (18 code lines, subsystem contracts/clob)
- S14: contracts/router/GTERouter.sol lines 1-373 (246 code lines, subsystem contracts/router)
