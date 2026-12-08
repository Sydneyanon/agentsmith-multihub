# Blind test #3: Megapot (code-423n4/2025-11-megapot @ f0a7297), 8 Dec 2026

Run: `runs/blind-megapot-20261208-074107` (45 min budget, AI harness `examples/megapot-blind-harness`, `--new-stages all`).
Blind protocol held: pre-reveal notes (`examples/megapot-blind-harness/PRE-REVEAL-NOTES.md`) written before the
report was opened; report opened only after every tool had stopped. Contest ended after 2025-06-01: held out from the library.

Judged findings: 3 High, 8 Medium (11).

## Per-tool grade (manual; a hit = the tool's output points at the root cause, not just the function)

| Tool / stage | Raw output | Judged findings caught |
|---|---|---|
| Foundry invariant | `property_refund_le_paid` broken | **M-01 (partial)**: referralFee changed mid-draw -> refund > paid (report PoC 5 variant only) |
| Medusa | same break | M-01 (partial, same) |
| Echidna short + long | same break | M-01 (partial, same) |
| ItyFuzz | 0 breaks | 0 |
| forge symbolic | timeout, 0 proved | 0 |
| Halmos | timeout, 0 | 0 |
| echidna-verify / certora / mutate | n/a or 0 | 0 |
| Slither (47) / Aderyn (118) | touched `_bridgeFunds` only as reentrancy-events / unused-return | 0 (no arbitrary-call lead on H-01) |
| Wake | failed (no JSON) | 0 |
| fork_diff | 0 | 0 |
| order_swap | not applicable | 0 |
| shadow_ledger | no model | 0 |
| time_adversary | 4, all the drawing-liveness artefact | 0 |
| untested_money | 6 generic "hot function" leads | 0 (names functions, catches nothing) |
| money_map | 13 functions flagged; 6/11 findings sit in them | 0 (a map, not a detector) |

Repros: 16/16 for `property_refund_le_paid` fail on replay (proven). `property_drawing_liveness` is a harness artefact:
`runJackpot` refunds excess ETH to the caller and the harness contract has no `receive`.

**Score: 1/11 (one Medium, partial). Pre-reveal prediction was <=1/11. Highs: 0/3.**

## Misses, by root cause

| Finding | Why every tool missed it |
|---|---|
| H-01 NFT theft via `_bridgeFunds` arbitrary `to.call(data)` | Harness relay target was a fixed mock; the fuzzer never chose `to`/`data`. Static has no "user-controlled call target in a custodian" rule. |
| H-02 subset-match gas DoS at settlement | No gas-bound property; fuzz ticket counts too small. |
| H-03 LP cap exceeded on settlement | Cap checked on deposit path only; harness property checked cap after deposits, not after settlement. |
| M-01 (other variants) admin globals mid-draw | Only referralFee was in the admin action set during active draws. |
| M-02 bridge ticket-price reference | No property on price used by the bridge path. |
| M-03 LP deposit DoS of setLPPoolCap | No admin-liveness property. |
| M-04 lpEarnings stuck in emergency | Emergency mode not in the action set with an exit-completeness property. |
| M-05 shared seed | Randomness-quality not modelled. |
| M-06 provider change -> sequence collision | Mock entropy provider had one global counter. |
| M-07 setEntropy mid-draw lock | Same family as M-01; admin swap during pending callback not fuzzed. |
| M-08 setPayoutCalculator mid-draw | Same family as M-01. |

## Autopsy check (I don't trust it as written)

`./hunt autopsy` output (`reports/BLIND-megapot-autopsy-proposals.jsonl`) over-credits:
1. It names `untested_money` as the cheapest signal for 6 findings. That stage lists hot functions; it never flagged
   the bug. Like money_map, it must not get detection credit.
2. It credits fuzz whenever a finding's function appears anywhere in a break sequence. That gives false credit for
   M-02, M-04 and M-07. Credit should need the broken property to relate to the finding's root cause.
Both are filed as proposals below. The manual grade above is the one that counts.

## Money map check (for the Grok discussion)

Megapot: 13 functions flagged, 6/11 judged findings inside them (46% of findings in a short list). That is useful
triage. Brix was the opposite (96/473 flagged, 39 inherited library rows, dependency column empty on 93/96).
Verdict: worth keeping, but only as a reading order for the AI harness step, and only after the Brix fixes.

## Cumulative (blind only; rechecks never count)

| Contest | Findings | Fuzzers | Static | Symbolic | ItyFuzz | New stages |
|---|---|---|---|---|---|---|
| Ramses (blind-ish) | see earlier report | - | - | 0 | 0 | - |
| Brix #2 | 3 | 0/3 | 3/3 via new xchain detectors (written after the reveal, so not blind credit) | 0 | 0 | 0 |
| Megapot #3 | 11 | 1/11 | 0/11 | 0/11 | 0/11 | 0/11 |

## Fixes applied after grading (TSK: "Do it all", 8 Dec 2026). None of this is blind credit for Megapot.

- **Autopsy v1.3:** untested_money and money_map never count as a catch. Fuzz credit comes from `grading/credit.json`
  (grader, after replay), with a word match fallback labelled unconfirmed. Properties in `grading/artefacts.json`
  never count. Megapot re-autopsy now = manual grade (M-01 fuzz only). Brix recheck keeps its real M-02 fuzz credit.
- **Harness coverage (the biggest lesson):** Megapot got 59 promises and the harness bound 9 properties. G11, R06,
  G05, S04 and G02 were selected and unused, and 4 of 11 findings sat in them. Stage 2 now writes
  `stage2/promise-coverage.json` (top-20 promises: bound / declared n/a / MISSING). On Megapot: 20/20 MISSING.
- **Protocol typing:** Megapot was typed amm+vault ("pool", "liquidity" and "tick" inside "ticket"). New
  lottery/raffle/randomness type. AMM keywords are tick-specific. Megapot now types as lottery: 19 focused promises
  instead of 59. Uniswap v3 still types as AMM.
- **Library v1.1:** K01 config frozen for in-flight periods, K02 cap holds on every path, K03 request ids across
  provider changes, K04 no user-chosen call from a custodian, K05 independent randomness. Brix X-PARITY,
  X-DUST-MINAMOUNT and X-RETURN-RECIPIENT are merged. Finder counts come from the report (K01 about 72 wardens:
  ranked low by design, the crowd finds it). Brix and Megapot are marked SPENT.
- **Detector CUSTODIAN-ARBCALL:** 1 lead on Megapot (H-01), 0 on about 1,650 clean files after excluding governance
  executors and gated functions. Written after reading H-01, so it is unproven until an unread contest.
- **Harness prompt v1.4:** admin setters in the action set during open periods, caps after every path, per-provider
  mock counters, fuzzer-chosen relay `to`/`data`, gas-bound properties, `receive()` on actors.
- **Money map v1.3 (verified 8 Dec):** Brix 96 rows -> 54 own + 42 inherited library rows folded. The `via` column
  works (e.g. `iTryIssuer.mintITRY via _mint, _transferIntoVault`). Raw calls to a variable target are now a money flow:
  Megapot `JackpotBridgeManager.claimWinnings via _bridgeFunds` (the H-01 path) was missing from the map and is now on
  it (13 -> 15 rows; Brix unchanged). Honest limit: the state-dependency column is still empty on 50/54 Brix rows,
  because those amounts come from parameters and oracle returns, not storage. The map now shows `params: ...` there
  instead of `-`.
- **Display:** stage-2 sequence args stored as lists for every tool.
