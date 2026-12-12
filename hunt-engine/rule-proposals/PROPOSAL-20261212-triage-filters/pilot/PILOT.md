# Triage-filters pilot: frozen before launch (12 Dec 2026)

TSK, 12 Dec 2026: approve a 0.2M-token pilot answering one question: can an agent take a real historical case and
produce evidence the checker can evaluate correctly? No grading, no promotion, no claim of improved detection; record
missing evidence, formatting failures and any manual intervention; stop at 0.2M tokens; no expansion. Then, on the two
checker gaps in `../PILOT-PREP.md`: "Go ahead" (pre-pilot fix, a unit test each, fresh freeze).

## Checker change made before launch (the only one; nothing changes after launch)

1. Proxies: a top-level call to a proxy (`fallback`, `receive` or a raw selector) whose first child is a delegatecall
   counts as a call of the implementation function, recorded under the proxy's label with the implementation label as
   `impl` (`top_calls`). F3/F5 treat a call as in scope if the proxy label or the implementation label is in scope.
2. Frozen deployment: `case.json` may name `deploy_ref`, a frozen test that only calls `_deployDefaults()`. Its
   top-level calls are dropped from a test or defaults trace only when they open that trace exactly (`strip_deploy`);
   any other order or an extra call keeps them, judged as usual. The dropped counts are recorded per item.

Unit tests: `tests/test_triage_filters.py` (fixture `ProxyDeploy.t.sol`, `VaultProxy.sol`, `items_px.json`): an
unprivileged drain through a proxy with an owner call inside the frozen deployment is a CLAIM with `deploy_ref` and
PRIVILEGED without it; a proxy item naming a function the attack never calls is NOT_DEMONSTRATED; an owner call after
the deployment stays privileged (CONFIG_ONLY); the original fixture gives the same statuses with `deploy_ref` set;
parser tests for proxy resolution and the exact-prefix rule. 9/9 pass. Full hunt-engine suite: 325 passed, 1 skipped,
1 failed (`test_live_lessons_private::test_hub_down_on_a_practice_night...`, a date-dependent live-term-list test that
fails the same way with these changes stashed; unrelated).

## Case: Basin (Code4rena 2024-07), seen from now on

Practice run practice-2024-07-basin-20261208-191908, review A: 9 seen-low + 3 dropped = 12 items (`inputs/items.json`,
renumbered A-L01..A-L09, A-D01..A-D03, text unchanged); filed claims A-01..A-03 for F1 (`inputs/claims.json`). Not in
the v1 or LW-1 sets, the holdout, sealed sets or the bounty list. Basin is excluded from any later fresh set.

## Frozen files (sha256)

| File | sha256 |
|---|---|
| tools/triage_filters.py | a3e36ad22dd174ddf1ecd5f41088aaaf5410be6f8f64c0071276a37897e85973 |
| tests/test_triage_filters.py | 94830c64be143df211fb76d4b7915104e26792c39734225ab5b782d269846824 |
| rule-proposals/PROPOSAL-20261212-triage-filters/SPEC.md | 7bdaebea10ce71f49d276fc33532276486476823937386d304fdaccc995e73af |
| pilot/inputs/TASK.txt | 617adf7ed234eb2003d050b6640bbfc3df92d17889efddd7c15dc57cb4aacdac |
| pilot/inputs/case.json (workspace path as run) | 7288d8dd0c5f209b2a9245dbf9b4dd05a5614e38bbe89cd10673fc33f076b197 |
| pilot/inputs/items.json | bc0199896903aa7d14b5e0b83d4c73ba66c93020e7aefa1c1fa939fdc957af69 |
| pilot/inputs/claims.json | 03dc98a50ca84cd1b1c03bd835435685ea03881a3302ba8885695bcd64ff5032 |
| pilot/inputs/Defaults.sol | ae4f01ac38bf56c7df31f3dd853fe8df2c1731f2d2a89fe8f6b30822e5530c6a |
| pilot/inputs/DeployRef.t.sol | 62fe55059dc1f81cbdca6e5b411567bedd46c2583ba0350f3d794dda858a613b |

## Run plan

One isolated Opus agent (guarded to its own run folder: no network, no interpreters, nothing outside the folder), the
TASK above, no other context. Then the frozen checker runs once on its `promoted.json`. Recorded: tokens, whether
`triage.json` / `promoted.json` parse, each promoted item's checker status and reason, missing fields, tests that do
not run, and every manual intervention (none planned). Stop at 0.2M tokens. No grading, no matcher, no key.
