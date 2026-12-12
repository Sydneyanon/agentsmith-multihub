# Checker v3: the four pilot-2 defects fixed, Stakehouse re-test and Sentinel review (frozen 12 Dec 2026)

TSK, 12 Dec 2026: fix all four defects with a test each; re-test Stakehouse, which must pass without manual
intervention; confirm the checker still rejects genuinely privileged actions and merges genuine duplicates without
merging distinct bugs; Sentinel reviews the corrected checker; every agent and reviewer run has an enforceable token cap.
No 1.5-2M test.

## Fixes (tools/triage_filters.py) and their tests (tests/test_triage_filters.py)
| Defect (pilot2/RESULT.md) | Fix | Tests |
|---|---|---|
| 1. TASK hid the routine list | `render_task` fills {SCOPE} and {ROUTINE}; new template `TASK-v3.txt` tells the agent that routine operations may be performed by the privileged role, and that views and plain ETH sends are not privileged; scope comes from the case, not a missing scope.txt | test_fix1_task_lists_routine_operations_and_scope, test_fix1_frozen_task_template_uses_the_placeholders |
| 2. F3 flagged views and ETH sends | staticcalls and plain ETH transfers (receive / empty fallback) are exempt and listed as `F3_exempt`; any other call by the test contract or a privileged label still counts | test_fix2_views_and_plain_eth_by_test_contract_are_not_privileged, test_fix2_test_contract_state_change_is_still_privileged, test_fix2_owner_only_call_is_still_privileged, TraceParser.test_static_and_plain_eth_marks |
| 3. F5 missed defaults via a helper | `_deployDefaults(` found through local helpers (up to 4 levels), or the frozen deployment's calls seen in the defaults trace | test_fix3_defaults_through_a_helper_count, test_fix3_defaults_test_without_the_deployment_is_still_config_only |
| 4. F1 dead without lines; function names merged distinct bugs | F1 near-match is by root-cause location only (same file, lines within 5); a claim's location is its faulty_line, else File.sol:N or "line(s) N" in its text; claims with none are reported, not silently skipped | test_fix4_duplicate_by_root_cause_location_merges_even_with_other_functions, test_fix4_distinct_bug_in_same_functions_is_not_merged, test_fix4_claim_without_location_is_reported |

Synthetic fixture: `Fix3.t.sol`; Vault gained `receive()` (ProxyDeploy cast made payable). Checker tests 20/20 +
cap tests 3/3. Full suite 339 passed, 1 skipped, 1 failed (the date-dependent live-term-list test, unrelated, as before).

## Enforced token caps (tools/capped_agent.py, tests/test_capped_agent.py)
Each run is a `claude -p` process with streamed usage; the wrapper kills it when tokens reach cap - 15k, with a dollar
cap as a second stop. Isolated: own folder only (guard hook), no MCP, no user settings. A live probe (Haiku) confirmed
the guard denies reads outside the folder. Claude Code's own setup costs about 32k tokens per run, inside the cap.

## Stakehouse re-test (frozen before the run)
- Same case and 13 items as pilot 2, fresh workspace (no earlier tests), `Defaults.sol` / `DeployRef.t.sol` as pilot 2.
- Claims: r1be2bc's 9 filed claims, now with locations derived mechanically (`retest-inputs/claims.json`).
- Agent: Opus, TASK-v3 rendered for the case, **cap 150,000 tokens**, $6 backstop. No intervention of any kind.
- PASS: the agent's `promoted.json` contains s09 or d01 and the frozen checker returns CLAIM for it with no edit to any
  agent file. Anything else is FAIL, recorded as is.
- Then Sentinel (Fable, own folder with copies of the checker, tests, SPEC, TASK-v3, the re-test evidence and code),
  **cap 90,000 tokens**, $8 backstop: are the four defects resolved, does it still reject genuine privilege, merge
  genuine duplicates and keep distinct bugs apart, and is the Stakehouse verdict right?
- Total cap for this step: 240,000 tokens.

## Frozen files (sha256)
| File | sha256 |
|---|---|
| tools/triage_filters.py | 6a8324265fbb885b73c0f1c0cfb097259746ec8a12ef90e7d2493879470aaf83 |
| tools/capped_agent.py | c106eb059c14012c0df943506d9f3905c188f08a3699ab1ff139f9eecb9ef1b6 |
| tests/test_triage_filters.py | 5df87be18ddf3e0a8491bcce4488667f215fed831f0131c56d6aed9c898b0991 |
| rule-proposals/PROPOSAL-20261212-triage-filters/TASK-v3.txt | fc6a9d173cecc880085d88e0c289fd2e517f9fe315d0e90b74e25fdb349ca8e3 |
| retest case.json (as run) | 613b95622d5fea7ecdf620781a0ee1d1fda84e1b185af6898437efcda592ff1e |
| retest-inputs/claims.json | bbf0a269a8bf96f67f978f81ed7ef13fad72b71d815b0231334d5e1771311bab |
| retest prompt (rendered) | 1d7009270bc9b41a1b232f7433843adc841bc37c1532baaf39292667029083b2 |
