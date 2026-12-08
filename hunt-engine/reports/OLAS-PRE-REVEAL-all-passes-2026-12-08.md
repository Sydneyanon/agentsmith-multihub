# Olas governance blind #4: pre-reveal record for all three passes (written before the sealed report is opened)

Every tool and agent has stopped. The sealed report is unread. Pass 1 triage: `OLAS-PRE-REVEAL-baseline-2026-12-08.md`.

## Candidate root causes on the table (deduplicated), and which pass has them with a replayed proof

| # | Root cause | Pass 1 (engine, v1 harness) | Pass 2 (engine + Megapot lessons, v2 harness) | Pass 3 (3 reviewers) |
|---|---|---|---|---|
| R1 | GuardCM ignores ETH value and bridge refund/value arguments: CM can route Timelock ETH to itself | no | yes: `property_cm_no_value_leak` (H3; Foundry + Medusa) | yes: A-01, B3, C-05 (three independent) |
| R2 | Wormhole verifier rejects WormholeRelayerTimelock's 6-arg call: CM cannot act on Wormhole chains | yes: `guard_liveness_wormhole_wrt` (H1) | yes | yes: A-02, B1, C-06 |
| R3 | Wormhole 5-arg form held to the 7-arg minimum length (324) | yes: `guard_liveness_wormhole_5arg` (H2) | yes | yes: B2, C-06 |
| R4 | Check proposal cancelable by anyone (Bravo cancel after power decay / front-run propose+cancel): CM pause blocked forever | no | no | yes: C-01 |
| R5 | Anyone cancels a Succeeded/Queued DAO proposal after proposer power decays | no | no | yes: C-01b |
| R6 | While paused the CM removes the guard; unpause restores nothing | noise-class in pass 1 (paused guard) | partly: `guard_unpause_sticks` (H5) is the re-pause variant | yes: C-02 |
| R7 | Defeated check proposal stays Defeated: CM re-pauses forever | no | yes: `guard_unpause_sticks` (H5) | yes: C-04 |
| R8 | Scheduled operations outlive pause / whitelist removal (guard never checks execute) | no | yes: `guard_revocation_effective` (H4) | yes: C-03 |
| R9 | governorDelay < Timelock minDelay bricks queue | broke only via paused guard (noise) | yes: `governor_queue_live` (H6), DAO path | noted as known (in-scope CAUTION comment) |
| R10 | CM pre-schedules a DAO proposal's operation id: queue reverts | no | yes: `governor_queue_live` (H7) | noted as known (OZ WARNING) |
| R11 | WRT.transferTokens reverts on no-return tokens; no sweep | no | yes: `wrt_usdt_like_token` (H8) | yes: A-03 |
| R12 | Guard gas grows ~1000 gas/byte: large authorised schedules exceed the block limit | no | yes: `guard_gas_bounded` (H9, extrapolated) | no |
| R13 | A registered bridge mediator can never be unregistered | no | noted, no property | yes: B4 |

Pass 2 also re-broke the five pass-1 "paused guard" noise properties, plus `governor_exec_requires_success` and
`wrt_fee_token` (new, not yet triaged: treat as unclassified, no credit unless the replay matches a judged root cause).

Credit rule (fixed now): every pass-2 break above was pre-registered by the harness writer (H1-H9), so it is credited to
the AI step with the fuzzers as confirmation. Pass 3 is AI review. No fuzzer found anything un-hinted in any pass.

## My predictions before opening the report
- R1 (unchecked value/refund) is the most likely judged High/Medium. R2 likely Medium or QA. R4 plausible Medium.
- R3, R11, R12, R13 likely QA/Low (not counted). R6-R10 at risk of "design / trusted role / known OZ warning".
- Expected judged H/M matched: pass 1: 0-1, pass 2: 1-3, pass 3: 2-4. Engine-alone (fuzzer, un-hinted): 0.
