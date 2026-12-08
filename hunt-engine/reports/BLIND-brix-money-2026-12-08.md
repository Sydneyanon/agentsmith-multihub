# Blind test #2: Code4rena 2025-11-brix-money (2026-12-08, Sydney UTC+11)

**Contest:** Brix Money (iTRY / wiTRY), Code4rena. Ran 2025-11-26 to **2025-12-03 20:00 UTC** (2025-12-04 07:00 Sydney). 1324 nSLOC, Foundry, 0 High / **3 Medium**.
Repo https://github.com/code-423n4/2025-11-brix-money, pinned at **79e36ae** (contest-start README). HEAD c40317b adds a post-contest discord export, so it was excluded.
Report: https://code4rena.com/reports/2025-11-brix-money (published 2026-02-10).
**Why this one:** it ended after 2025-06-01, it is small, it builds with Foundry, it is a fork of Ethena staking (so fork_diff gets tested on a non-Uniswap upstream), and its protocol type (stablecoin + ERC4626 staking) differs from Ramses (CL AMM + gauges). It was chosen from the README metadata only.

Run: `runs/blind-brix-20261208-144622`. Stages 0-1 ran 14:46:23-14:46:59. Stage 2 onward ran from 14:50:02 to 15:34:15 (**44.2 min**, budget 45). Harness: `examples/brix-blind-harness` (12 properties + 2 shadow), with `PRE-REVEAL-NOTES.md` written before any finding was read.

## Caveats (read first)
- **The harness did not deploy the cross-chain contracts** (LayerZero OFTs, wiTryVaultComposer, UnstakeMessenger), because there is no offline endpoint. **All 3 Mediums are in exactly that code**, so the fuzz, symbolic and behavioural tools never executed the buggy paths. This result mostly measures harness coverage, not tool quality.
- **Peeks:** before the run I fetched the report page once, only to count H/M (the "0 HIGH / 3 MEDIUM" sentence), and sealed it unread in /tmp/sealed until all tools had finished. Contamination risk: the contest ended Dec 2025. I had no memory of its findings.
- The harness author read the in-scope source while writing wrappers. Three pre-reveal notes were recorded. #2 (unstakeThroughComposer lacks the cooldownDuration==0 bypass) turned out to be **QA-01** in the report, and #3 is close to QA-04. Neither is H/M.
- Build prep: the repo's tests and scripts were moved out of the workspace copy and via_ir was set to false. The src compiles in about 2 s that way; the original tests need via_ir and took more than 5 min on one thread.
- Upstream `ethena-2023-10` (code-423n4/2023-10-ethena @9fd8e26) was added to `hunt-library/upstreams/registry.json` for fork_diff. That is a normal hunt step, since the README says "extensions to the Ethena Staking contract".
- Engine v1.2 fixes were applied before the run. Backup: /home/box/hunt-engine-backups/engine-20261208-1450.
  - Halmos prebuild during stage 2, plus a slot of at least 420 s.
  - untested_money baseline cached from the stage-2 breaks, with seeded build dirs.
  - Repros run under nice with `--threads 2`.
  - `HUNT_DETECTORS_OUT` for the autopsy.
- Grading of the 2 fuzz breaks: neither is in the report's H/M list or its highlighted QA list. "setVestingPeriod after vesting re-locks rewards" is an admin action, and centralization is out of scope. "Mint to a non-whitelisted address in WHITELIST_ENABLED" breaks the README wording but was not awarded. Both are therefore counted as **noise**, even though both reproduce.

## Per-tool scorecard (Brix vs Ramses)
Ramses = the earlier blind A/B, arm b (`ab-b-new-20261208-110730`), which has 2 key Mediums.

| tool | Brix runtime (s) | Brix TP (of 3 M) | Brix missed | Brix noise (leads/breaks) | Brix repro | Ramses result |
|---|---|---|---|---|---|---|
| Foundry invariant short / long | 415 / 544 | 0 | 3 | 2 breaks (share_price, whitelist) | 6/6 fail on replay (reproduced) | M-01 + M-02 |
| Medusa short / long | 422 / 560 | 0 | 3 | same 2 | 6/6 reproduced | M-01 + M-02 |
| Echidna short / long | 448 / 651 (incl. shrinking) | 0 | 3 | same 2 | 4/4 reproduced | M-01 + M-02 |
| ItyFuzz | 232 (212 fuzzing, 0 objectives) | 0 | 3 | 0 | - | 0 |
| Halmos | 73 (prebuilt in 107 s during stage 2; 17 checks pass, 2 all-revert) | 0 | 3 | 0 | - | did not run (compile starved) |
| forge --symbolic | 7 (every check "Stuck: no successful paths", i.e. a tool failure) | 0 | 3 | 0 (19 stuck, not leads) | - | 0 |
| Echidna verify / Certora (sanity) / forge mutate | 18 / 72 / 98 (partial) | 0 | 3 | 0 | - | 0 |
| Slither + Aderyn + Wake (static) | 7 + 3 + 9 | 0 | 3 | 293 static leads (27 Slither in scope). ~15 touch composer/messenger files, but none on the bug lines | - | 0 (22 noise) |
| Money map | 6.5 | 0 (lists all 3 affected functions as rows, not leads) | 3 | - | - | helper (both) |
| Promises library (54 selected) | - | 0 | 3 | - | - | helper (both) |
| fork_diff (Ethena upstream) | 0.1 | 0 | 3 | 4 (cooldown/fastRedeem diffs) | - | **M-02** |
| shadow_ledger | 733 (Foundry 350 + Medusa 280 fuzz s) | 0 | 3 | 0 | - | M-01 (likely) |
| time_adversary | 11 | 0 | 3 | 7 (one root cause: whitelist) | - | **M-02** |
| order_swap | 200 | 0 | 3 | 0 | - | 0 |
| untested_money | 804 (31 mutants: 2 killed, 29 survived; baseline cached, 13 s warm builds) | 0 | 3 | 14 survivor leads | - | 0 (1 mutant) |
| miss_autopsy | offline | - | - | its 3 "hits" are spurious name collisions (see proposals) | - | M-02 = fork_diff |

**Totals on Brix: 0 of 3 H/M caught** (Ramses: 2 of 2). 2 unique invariant breaks, 16/16 repros reproduced (sequential, no OOM).

## Tools still at zero across both blind runs
ItyFuzz, order_swap, untested_money, Halmos (fixed and now running, but 0 breaks), forge --symbolic, Echidna verify, Certora sanity, forge mutate, and Slither/Aderyn/Wake as standalone leads.
Tools that scored on Ramses but not here: Foundry, Medusa, Echidna, fork_diff, shadow_ledger, time_adversary. None of them could reach the cross-chain code.

## Autopsy proposals (not merged)
See `reports/BLIND-brix-money-autopsy-proposals.md` (and the raw `.jsonl`).
- P1 role propagation through composer/proxy paths (unused `_depositor` param tell).
- P2 LayerZero `minAmountLD == amountLD` dust DoS.
- P3 cross-chain recipient = msg.sender (AA/multisig).
- P4 LayerZero mock-endpoint harness template.
- P5 autopsy matcher fix.
- P6 cap untested_money's share of the reserve.
